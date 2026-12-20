import { describe, expect, it } from 'vitest'
import {
  type BoardState,
  type Scene,
  type Shot,
  type Take,
  buildImagePrompt,
} from '@storyboard/shared'
import {
  buildSceneTabs,
  computeSceneProgress,
  buildSceneView,
  defaultTakeId,
  isSpeakerOffScreen,
  isTakeOutdated,
  queuePosition,
  sameSceneTabs,
  tabAfterClosing,
} from '@/lib/board.ts'
import { SAMPLE_CHARACTERS } from '@storyboard/shared/testing'

const take = (id: string, status: Take['status'], prompt: string | null = null) =>
  ({ id, status, prompt }) as Take

describe('defaultTakeId', () => {
  it('shows a take that is still in progress first', () => {
    expect(defaultTakeId([take('a', 'done'), take('b', 'generating')], 'a')).toBe('b')
  })

  it('otherwise shows the picked take, even when a newer one failed', () => {
    expect(defaultTakeId([take('a', 'done'), take('b', 'error')], 'a')).toBe('a')
  })

  it('otherwise shows the newest take, or nothing', () => {
    expect(defaultTakeId([take('a', 'error'), take('b', 'done')], null)).toBe('b')
    expect(defaultTakeId([], null)).toBeNull()
  })
})

describe('queuePosition', () => {
  it('is 1-based and null when not waiting', () => {
    const queue = { concurrency: 3, runningTakeIds: ['r'], queuedTakeIds: ['x', 'y'] }
    expect(queuePosition(queue, 'y')).toBe(2)
    expect(queuePosition(queue, 'r')).toBeNull()
  })
})

describe('isTakeOutdated', () => {
  const shot = {
    shotSize: 'close',
    setting: 'evening',
    action: 'Maya waits.',
    characters: ['maya'],
    visualNotes: '',
  } as unknown as Shot

  it('is false for a take made from the current shot text', () => {
    expect(
      isTakeOutdated(
        take('a', 'done', buildImagePrompt(shot, SAMPLE_CHARACTERS)),
        shot,
        SAMPLE_CHARACTERS,
      ),
    ).toBe(false)
  })

  it('is true after the action was edited', () => {
    const before = buildImagePrompt(shot, SAMPLE_CHARACTERS)
    expect(
      isTakeOutdated(
        take('a', 'done', before),
        { ...shot, action: 'Maya laughs.' },
        SAMPLE_CHARACTERS,
      ),
    ).toBe(true)
  })

  it('is false for a take that has not started yet', () => {
    expect(isTakeOutdated(take('a', 'queued'), shot, SAMPLE_CHARACTERS)).toBe(false)
  })
})

describe('buildSceneView', () => {
  const shotA = { id: 'a', sceneId: 's', number: 1, duration: 4, pickedTakeId: null } as Shot
  const shotB = { id: 'b', sceneId: 's', number: 2, duration: 3, pickedTakeId: null } as Shot
  const takeOfB = { id: 't', shotId: 'b', number: 1, status: 'queued' } as Take
  const state = (takes: Take[]) => ({
    characters: SAMPLE_CHARACTERS,
    scenes: [{ id: 's' } as never],
    shots: [shotB, shotA],
    takes,
    queue: { concurrency: 3, runningTakeIds: [], queuedTakeIds: [] },
  })

  it('keeps the view of a shot whose takes did not change', () => {
    const before = buildSceneView(state([takeOfB]), 's')!
    const after = buildSceneView(state([{ ...takeOfB, status: 'generating' }]), 's')!
    expect(after.shots.map((view) => view.shot.id)).toEqual(['a', 'b'])
    expect(after.shots[0]).toBe(before.shots[0])
    expect(after.shots[1]).not.toBe(before.shots[1])
    expect(after.shots[1]!.status).toBe('generating')
    expect(after.progress.statusCounts).toMatchObject({ idle: 1, generating: 1 })
  })
})

describe('isSpeakerOffScreen', () => {
  it('is true only for a line whose speaker is not in the shot', () => {
    const line = { speaker: 'claire', text: 'Hi.' }
    expect(isSpeakerOffScreen({ characters: ['maya'], line })).toBe(true)
    expect(isSpeakerOffScreen({ characters: ['claire'], line })).toBe(false)
    expect(isSpeakerOffScreen({ characters: [], line: null })).toBe(false)
  })
})

describe('buildSceneTabs', () => {
  const scene = (id: string, status: Scene['status'], createdAt: string) =>
    ({ id, heading: `Scene ${id}`, status, createdAt }) as Scene
  const shot = (id: string, sceneId: string, pickedTakeId: string | null = null) =>
    ({ id, sceneId, number: 1, duration: 3, pickedTakeId }) as Shot
  const takeOf = (id: string, shotId: string, status: Take['status']) =>
    ({ id, shotId, number: 1, status }) as Take
  const tabsOf = (state: Partial<BoardState>) =>
    buildSceneTabs({ scenes: [], shots: [], takes: [], ...state } as BoardState)

  it('lists scenes oldest first, so a new scene opens on the right', () => {
    const tabs = tabsOf({
      scenes: [scene('new', 'splitting', '2026-02-01'), scene('old', 'failed', '2026-01-01')],
    })
    expect(tabs.map((tab) => [tab.id, tab.state])).toEqual([
      ['old', 'failed'],
      ['new', 'splitting'],
    ])
  })

  it('says a scene is working while any take is queued or generating, even next to an error', () => {
    const [tab] = tabsOf({
      scenes: [scene('s', 'ready', '2026-01-01')],
      shots: [shot('a', 's'), shot('b', 's')],
      takes: [takeOf('1', 'a', 'error'), takeOf('2', 'b', 'queued')],
    })
    expect(tab!.state).toBe('working')
  })

  it('then flags errors, then done when every shot is picked, else waiting', () => {
    const state = (takeStatus: Take['status'], pickedTakeId: string | null) =>
      tabsOf({
        scenes: [scene('s', 'ready', '2026-01-01')],
        shots: [shot('a', 's', pickedTakeId)],
        takes: [takeOf('1', 'a', takeStatus)],
      })[0]!
    expect(state('error', null).state).toBe('error')
    expect(state('done', '1')).toMatchObject({ state: 'done', pickedShots: 1, totalShots: 1 })
    expect(state('done', null).state).toBe('waiting')
  })

  it('counts only the shots of its own scene', () => {
    const tabs = tabsOf({
      scenes: [scene('s', 'ready', '2026-01-01'), scene('t', 'ready', '2026-01-02')],
      shots: [shot('a', 's'), shot('b', 't'), shot('c', 't')],
    })
    expect(tabs.map((tab) => tab.totalShots)).toEqual([1, 2])
  })
})

describe('sameSceneTabs', () => {
  const tab = { id: 's', heading: 'H', state: 'working' as const, pickedShots: 1, totalShots: 3 }

  it('ignores a rebuilt array with the same content and notices a changed field', () => {
    expect(sameSceneTabs([tab], [{ ...tab }])).toBe(true)
    expect(sameSceneTabs([tab], [{ ...tab, state: 'error' }])).toBe(false)
    expect(sameSceneTabs([tab], [])).toBe(false)
  })
})

describe('tabAfterClosing', () => {
  const tab = (id: string) =>
    ({ id, heading: id, state: 'waiting', pickedShots: 0, totalShots: 0 }) as const
  const tabs = [tab('a'), tab('b'), tab('c')]

  it('moves to the tab on the right, else on the left, else nowhere', () => {
    expect(tabAfterClosing(tabs, 'b')).toBe('c')
    expect(tabAfterClosing(tabs, 'c')).toBe('b')
    expect(tabAfterClosing([tab('a')], 'a')).toBeNull()
    expect(tabAfterClosing(tabs, 'missing')).toBeNull()
  })
})

describe('computeSceneProgress', () => {
  it('counts picked shots, duration and statuses', () => {
    const progress = computeSceneProgress([
      { shot: { duration: 4, pickedTakeId: 't1' }, status: 'generating' },
      { shot: { duration: 6, pickedTakeId: null }, status: 'error' },
      { shot: { duration: 3, pickedTakeId: null }, status: 'queued' },
      { shot: { duration: 2, pickedTakeId: null }, status: 'idle' },
    ])
    expect(progress).toEqual({
      totalShots: 4,
      pickedShots: 1,
      durationSeconds: 15,
      statusCounts: { idle: 1, queued: 1, generating: 1, ready: 0, error: 1 },
    })
  })
})
