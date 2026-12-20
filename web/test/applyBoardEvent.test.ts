import { describe, expect, it } from 'vitest'
import type { BoardState, Take } from '@storyboard/shared'
import { applyBoardEvent } from '@/lib/applyBoardEvent.ts'

const emptyState: BoardState = {
  characters: [],
  scenes: [],
  shots: [],
  takes: [],
  queue: { concurrency: 3, runningTakeIds: [], queuedTakeIds: [] },
}
const take = (id: string, status: Take['status']) => ({ id, shotId: 's', status }) as Take

describe('applyBoardEvent', () => {
  it('adds a new entity and replaces an existing one by id', () => {
    const added = applyBoardEvent(emptyState, { type: 'take', take: take('t1', 'queued') })
    const updated = applyBoardEvent(added, { type: 'take', take: take('t1', 'done') })
    expect(updated.takes).toEqual([take('t1', 'done')])
    expect(added.takes).toEqual([take('t1', 'queued')]) // previous state untouched
  })

  it('adds a new character and replaces an edited one', () => {
    const maya = { id: 'maya', name: 'Maya', look: 'a', outfit: 'b' }
    const added = applyBoardEvent(emptyState, { type: 'character', character: maya })
    const renamed = applyBoardEvent(added, {
      type: 'character',
      character: { ...maya, name: 'Mia' },
    })
    expect(renamed.characters).toEqual([{ ...maya, name: 'Mia' }])
  })

  it('removes a deleted character', () => {
    const maya = { id: 'maya', name: 'Maya', look: 'a', outfit: 'b' }
    const claire = { id: 'claire', name: 'Claire', look: 'c', outfit: 'd' }
    const state = { ...emptyState, characters: [maya, claire] }
    expect(
      applyBoardEvent(state, { type: 'characterDeleted', characterId: 'maya' }).characters,
    ).toEqual([claire])
  })

  it('replaces the queue snapshot', () => {
    const queue = { concurrency: 3, runningTakeIds: ['a'], queuedTakeIds: ['b'] }
    expect(applyBoardEvent(emptyState, { type: 'queue', queue }).queue).toBe(queue)
  })

  it('removes a deleted scene with its shots and their takes, and nothing else', () => {
    const state = {
      ...emptyState,
      scenes: [{ id: 'a' }, { id: 'b' }],
      shots: [
        { id: 's1', sceneId: 'a' },
        { id: 's2', sceneId: 'b' },
      ],
      takes: [
        { id: 't1', shotId: 's1' },
        { id: 't2', shotId: 's2' },
      ],
    } as unknown as BoardState
    const next = applyBoardEvent(state, { type: 'sceneDeleted', sceneId: 'a' })
    expect(next.scenes.map((scene) => scene.id)).toEqual(['b'])
    expect(next.shots.map((shot) => shot.id)).toEqual(['s2'])
    expect(next.takes.map((item) => item.id)).toEqual(['t2'])
  })
})
