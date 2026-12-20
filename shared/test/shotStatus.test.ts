import { describe, expect, it } from 'vitest'
import type { TakeStatus } from '../src/domain.ts'
import { deriveShotStatus, shotsOfScene } from '../src/shotStatus.ts'

const takes = (...statuses: TakeStatus[]) => statuses.map((status) => ({ status }))

describe('deriveShotStatus', () => {
  it.each([
    [[], 'idle'],
    [['queued'], 'queued'],
    [['generating'], 'generating'],
    [['done'], 'ready'],
    [['error'], 'error'],
    [['error', 'error'], 'error'],
    [['done', 'error'], 'ready'],
    [['error', 'done'], 'ready'],
    [['done', 'queued'], 'queued'],
    [['error', 'queued', 'generating'], 'generating'],
  ] as [TakeStatus[], string][])('%j → %s', (statuses, expected) => {
    expect(deriveShotStatus(takes(...statuses))).toBe(expected)
  })
})

describe('shotsOfScene', () => {
  it('keeps one scene and sorts by shot number', () => {
    const shots = [
      { id: 'b', sceneId: 's1', number: 2 },
      { id: 'x', sceneId: 's2', number: 1 },
      { id: 'a', sceneId: 's1', number: 1 },
    ]
    expect(shotsOfScene(shots, 's1').map((shot) => shot.id)).toEqual(['a', 'b'])
  })
})
