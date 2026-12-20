import type { BoardEvent, BoardState } from '@storyboard/shared'

function upsert<T extends { id: string }>(list: readonly T[], item: T): T[] {
  const index = list.findIndex((existing) => existing.id === item.id)
  if (index === -1) return [...list, item]
  const next = [...list]
  next[index] = item
  return next
}

/** Merges one server event into the cached board state (immutably, for React Query). */
export function applyBoardEvent(state: BoardState, event: BoardEvent): BoardState {
  switch (event.type) {
    case 'scene':
      return { ...state, scenes: upsert(state.scenes, event.scene) }
    case 'shot':
      return { ...state, shots: upsert(state.shots, event.shot) }
    case 'take':
      return { ...state, takes: upsert(state.takes, event.take) }
    case 'queue':
      return { ...state, queue: event.queue }
    case 'character':
      return { ...state, characters: upsert(state.characters, event.character) }
    case 'characterDeleted':
      return {
        ...state,
        characters: state.characters.filter((character) => character.id !== event.characterId),
      }
    case 'sceneDeleted': {
      const shotIds = new Set(
        state.shots.filter((shot) => shot.sceneId === event.sceneId).map((shot) => shot.id),
      )
      return {
        ...state,
        scenes: state.scenes.filter((scene) => scene.id !== event.sceneId),
        shots: state.shots.filter((shot) => !shotIds.has(shot.id)),
        takes: state.takes.filter((take) => !shotIds.has(take.shotId)),
      }
    }
  }
}
