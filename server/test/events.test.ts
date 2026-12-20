import type { AddressInfo } from 'node:net'
import { EventEmitter } from 'node:events'
import type { Request, Response } from 'express'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type BoardEvent, SAMPLE_SCENE_TEXT, SSE_HEARTBEAT_MILLISECONDS } from '@storyboard/shared'
import { BoardEvents } from '../src/board/boardEvents.ts'
import { createEventsHandler } from '../src/http/events.ts'
import { createTestBoard } from './support/testBoard.ts'

let close: () => Promise<void> = async () => {}
afterEach(() => close())

describe('GET /api/events', () => {
  it('streams board changes as Server-Sent Events', async () => {
    const testBoard = await createTestBoard()
    const server = testBoard.app.listen(0)
    const abort = new AbortController()
    close = async () => {
      abort.abort()
      server.close()
      await testBoard.cleanup()
    }
    const { port } = server.address() as AddressInfo

    const response = await fetch(`http://localhost:${port}/api/events`, { signal: abort.signal })
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()

    testBoard.board.createScene(SAMPLE_SCENE_TEXT)

    let buffer = ''
    while (!buffer.includes('data: ')) buffer += (await reader.read()).value ?? ''
    const firstEvent = JSON.parse(buffer.split('data: ')[1]!.split('\n')[0]!) as BoardEvent
    expect(firstEvent).toMatchObject({ type: 'scene', scene: { status: 'splitting' } })
  })

  it('sends a named heartbeat event until the client leaves', () => {
    vi.useFakeTimers()
    try {
      const request = new EventEmitter() as unknown as Request
      const written: string[] = []
      const response = {
        writeHead: () => response,
        write: (chunk: string) => written.push(chunk),
      } as unknown as Response
      createEventsHandler(new BoardEvents())(request, response)

      vi.advanceTimersByTime(SSE_HEARTBEAT_MILLISECONDS)
      expect(written.at(-1)).toBe('event: heartbeat\ndata: {}\n\n')

      request.emit('close')
      const countAfterClose = written.length
      vi.advanceTimersByTime(SSE_HEARTBEAT_MILLISECONDS * 3)
      expect(written).toHaveLength(countAfterClose)
    } finally {
      vi.useRealTimers()
    }
  })
})
