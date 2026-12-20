import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type {
  BoardEvent,
  BoardState,
  Character,
  EditCharacterRequest,
  GenerateTakesRequest,
  Scene,
  Shot,
  Take,
} from '@storyboard/shared'
import { SSE_HEARTBEAT_MILLISECONDS, SSE_SILENCE_LIMIT_MILLISECONDS } from '@storyboard/shared'
import { applyBoardEvent } from '@/lib/applyBoardEvent'
import { api } from './client'

export const BOARD_QUERY_KEY = ['board'] as const

/**
 * Events that arrive while a state request is in flight. The server may build the snapshot before
 * sending some of them, so they are replayed over it: events come in order and carry whole
 * entities, so the last one per entity wins.
 */
let eventsDuringFetch: BoardEvent[] | null = null

async function fetchBoardState(): Promise<BoardState> {
  const buffer: BoardEvent[] = []
  eventsDuringFetch = buffer
  try {
    const state = await api.getState()
    return buffer.reduce(applyBoardEvent, state)
  } finally {
    if (eventsDuringFetch === buffer) eventsDuringFetch = null
  }
}

export function useBoardState() {
  return useQuery({
    queryKey: BOARD_QUERY_KEY,
    queryFn: fetchBoardState,
    staleTime: Infinity,
    retry: 2,
  })
}

function applyToCache(queryClient: QueryClient, events: readonly BoardEvent[]) {
  queryClient.setQueryData<BoardState>(BOARD_QUERY_KEY, (state) =>
    state ? events.reduce(applyBoardEvent, state) : state,
  )
}

/**
 * SSE events wait here until the next animation frame and are applied in one cache update:
 * "Згенерувати всі" sends dozens of events back to back, and the board renders once for them.
 */
let pendingEvents: BoardEvent[] = []
let flushPendingEvents: () => void = () => {}

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting'

const RECONNECT_DELAY_MILLISECONDS = 3000

/**
 * Keeps the cached board in sync with the server over SSE. Every time the stream opens, the first
 * time included, the whole state is refetched, so events sent while there was no stream do not
 * matter. A stream that stays silent past the heartbeat is reopened: after a server restart the
 * dev proxy can keep it open with nothing behind it, and the page would wait forever.
 */
export function useBoardEvents(): ConnectionStatus {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<ConnectionStatus>('connecting')

  useEffect(() => {
    let source: EventSource
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined
    let frame = 0
    let lastHeardAt = Date.now()
    const flush = () => {
      cancelAnimationFrame(frame)
      frame = 0
      if (pendingEvents.length === 0) return
      const events = pendingEvents
      pendingEvents = []
      applyToCache(queryClient, events)
    }
    flushPendingEvents = flush
    const connect = () => {
      lastHeardAt = Date.now()
      source = new EventSource('/api/events')
      source.addEventListener('heartbeat', () => {
        lastHeardAt = Date.now()
      })
      source.onopen = () => {
        lastHeardAt = Date.now()
        setStatus('live')
        void queryClient.invalidateQueries({ queryKey: BOARD_QUERY_KEY })
      }
      source.onerror = () => {
        setStatus('reconnecting')
        // The browser retries a dropped stream by itself, but gives up for good after an error
        // response (e.g. the dev proxy answering 500 while the server restarts).
        if (source.readyState === EventSource.CLOSED) {
          source.close()
          reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MILLISECONDS)
        }
      }
      source.onmessage = (message) => {
        lastHeardAt = Date.now()
        const event = JSON.parse(message.data as string) as BoardEvent
        eventsDuringFetch?.push(event)
        pendingEvents.push(event)
        if (frame === 0) frame = requestAnimationFrame(flush)
      }
    }
    connect()
    const silenceCheck = setInterval(() => {
      if (source.readyState !== EventSource.OPEN) return
      if (Date.now() - lastHeardAt < SSE_SILENCE_LIMIT_MILLISECONDS) return
      source.close()
      setStatus('reconnecting')
      clearTimeout(reconnectTimer)
      connect()
    }, SSE_HEARTBEAT_MILLISECONDS / 2)
    return () => {
      clearInterval(silenceCheck)
      clearTimeout(reconnectTimer)
      source.close()
      flush()
      if (flushPendingEvents === flush) flushPendingEvents = () => {}
    }
  }, [queryClient])

  return status
}

/**
 * Mutations show their result at once instead of waiting for the SSE event. Scenes and takes keep
 * changing on the server (split, generation), and their SSE events can overtake the HTTP response,
 * so a returned scene or take is only added when the cache does not have it yet. Shots change only
 * through these requests, so the returned shot is always applied. Events still waiting for their
 * frame are applied first, so an older event never lands on top of a newer response.
 */
export function useBoardActions() {
  const queryClient = useQueryClient()
  const addIfMissing = (event: Extract<BoardEvent, { type: 'scene' | 'take' }>) => {
    flushPendingEvents()
    queryClient.setQueryData<BoardState>(BOARD_QUERY_KEY, (state) => {
      if (!state) return state
      const known =
        event.type === 'scene'
          ? state.scenes.some((scene) => scene.id === event.scene.id)
          : state.takes.some((take) => take.id === event.take.id)
      return known ? state : applyBoardEvent(state, event)
    })
  }
  const applyScene = (scene: Scene) => addIfMissing({ type: 'scene', scene })
  const applyShot = (shot: Shot) => {
    flushPendingEvents()
    applyToCache(queryClient, [{ type: 'shot', shot }])
  }
  const applyTake = (take: Take) => addIfMissing({ type: 'take', take })

  return {
    createScene: useMutation({ mutationFn: api.createScene, onSuccess: applyScene }),
    retrySplit: useMutation({
      mutationFn: ({ sceneId, text }: { sceneId: string; text?: string }) =>
        api.retrySplit(sceneId, text),
      onSuccess: applyScene,
    }),
    generateTakes: useMutation({
      mutationFn: ({
        sceneId,
        shotStatus,
      }: {
        sceneId: string
        shotStatus: GenerateTakesRequest['shotStatus']
      }) => api.generateTakes(sceneId, shotStatus),
    }),
    editShot: useMutation({
      mutationFn: ({
        shotId,
        changes,
      }: {
        shotId: string
        changes: Parameters<typeof api.editShot>[1]
      }) => api.editShot(shotId, changes),
      onSuccess: applyShot,
    }),
    addTake: useMutation({ mutationFn: api.addTake, onSuccess: applyTake }),
    pickTake: useMutation({
      mutationFn: ({ shotId, takeId }: { shotId: string; takeId: string | null }) =>
        api.pickTake(shotId, takeId),
      onSuccess: applyShot,
    }),
  }
}

export type BoardActions = ReturnType<typeof useBoardActions>

/** Deleting a scene (closing its tab): removed from the cache at once, the SSE event is then a no-op. */
export function useDeleteScene() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: api.deleteScene,
    onSuccess: (_result, sceneId) => {
      flushPendingEvents()
      applyToCache(queryClient, [{ type: 'sceneDeleted', sceneId }])
    },
  })
}

/** Characters change only through these requests, so the returned character is always applied. */
export function useCharacterActions() {
  const queryClient = useQueryClient()
  const applyCharacter = (character: Character) => {
    flushPendingEvents()
    applyToCache(queryClient, [{ type: 'character', character }])
  }
  return {
    createCharacter: useMutation({ mutationFn: api.createCharacter, onSuccess: applyCharacter }),
    editCharacter: useMutation({
      mutationFn: ({
        characterId,
        changes,
      }: {
        characterId: string
        changes: EditCharacterRequest
      }) => api.editCharacter(characterId, changes),
      onSuccess: applyCharacter,
    }),
    deleteCharacter: useMutation({
      mutationFn: api.deleteCharacter,
      onSuccess: (_nothing, characterId) => {
        flushPendingEvents()
        applyToCache(queryClient, [{ type: 'characterDeleted', characterId }])
      },
    }),
  }
}
