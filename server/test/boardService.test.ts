import { afterEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_SCENE_TEXT, SHOT_LOCKED_MESSAGE, TAKE_LIMIT_MESSAGE } from '@storyboard/shared'
import { flushPromises } from './support/controlledGenerator.ts'
import { createTestBoard } from './support/testBoard.ts'

type TestBoard = Awaited<ReturnType<typeof createTestBoard>>
const cleanups: TestBoard[] = []
afterEach(async () => {
  // Several boards may share one directory: let every store finish writing before deleting it.
  const boards = cleanups.splice(0)
  await Promise.all(boards.map((testBoard) => testBoard.store.flush()))
  for (const testBoard of boards) await testBoard.cleanup()
})

async function readyBoard(directory?: string) {
  const testBoard = await createTestBoard({ directory })
  if (!directory) cleanups.push(testBoard)
  testBoard.board.createScene(SAMPLE_SCENE_TEXT)
  await testBoard.board.whenIdle()
  await testBoard.store.flush()
  return testBoard
}

const sortedShots = (testBoard: TestBoard) =>
  [...testBoard.board.getState().shots].sort((left, right) => left.number - right.number)

describe('BoardService', () => {
  it('fixes the image prompt when generation starts, so character edits made while queued are used', async () => {
    const testBoard = await readyBoard()
    const scene = testBoard.board.getState().scenes[0]!
    testBoard.board.generateTakes(scene.id, 'idle')
    const queuedTake = testBoard.board
      .getState()
      .takes.findLast((take) =>
        sortedShots(testBoard).some(
          (shot) => shot.id === take.shotId && shot.characters.includes('maya'),
        ),
      )!
    expect(queuedTake.status).toBe('queued')
    expect(queuedTake.prompt).toBeNull()

    testBoard.board.editCharacter('maya', { outfit: 'a red raincoat' })
    while (
      testBoard.generator.pending.size > 0 &&
      !testBoard.generator.pending.has(queuedTake.id)
    ) {
      testBoard.generator.succeed([...testBoard.generator.pending.keys()][0]!)
      await flushPromises()
    }

    expect(testBoard.generator.pending.get(queuedTake.id)?.prompt).toContain('a red raincoat')
  })

  it('locks a shot for edits while any of its takes is queued or generating', async () => {
    const testBoard = await readyBoard()
    const [first, second, third, fourth] = sortedShots(testBoard)
    // Three slots: the fourth shot's take waits in the queue.
    const takes = [first!, second!, third!, fourth!].map((shot) => testBoard.board.addTake(shot.id))
    const edit = (shotId: string) => () => testBoard.board.editShot(shotId, { duration: 6 })

    expect(edit(first!.id)).toThrow(SHOT_LOCKED_MESSAGE)
    expect(edit(fourth!.id)).toThrow(SHOT_LOCKED_MESSAGE)

    testBoard.generator.succeed(takes[0]!.id)
    testBoard.generator.fail(takes[1]!.id)
    await flushPromises()
    expect(testBoard.board.editShot(first!.id, { duration: 6 }).duration).toBe(6)
    expect(testBoard.board.editShot(second!.id, { duration: 6 }).duration).toBe(6)
  })

  it('keeps at most two takes of one shot in work at a time', async () => {
    const testBoard = await readyBoard()
    const shot = sortedShots(testBoard)[0]!
    const first = testBoard.board.addTake(shot.id)
    testBoard.board.addTake(shot.id)
    expect(() => testBoard.board.addTake(shot.id)).toThrow(TAKE_LIMIT_MESSAGE)

    testBoard.generator.fail(first.id)
    await flushPromises()
    expect(testBoard.board.addTake(shot.id).number).toBe(3)
    expect(() => testBoard.board.addTake(shot.id)).toThrow(TAKE_LIMIT_MESSAGE)
  })

  it('recovers after a restart: generating → queued again, queue order kept, split marked interrupted', async () => {
    const directory = (await readyBoard()).directory
    // An LLM that never answers keeps the second scene in "splitting" when we "crash".
    const before = await createTestBoard({
      directory,
      llmClient: { complete: () => new Promise(() => {}) },
    })
    cleanups.push(before)
    const scene = before.board.getState().scenes[0]!
    before.board.generateTakes(scene.id, 'idle')
    before.board.createScene(`${SAMPLE_SCENE_TEXT}\n\nMAYA: Again.`)
    const takesBefore = before.board.getState().takes
    expect(takesBefore.filter((take) => take.status === 'generating')).toHaveLength(3)
    await before.store.flush()

    const after = await createTestBoard({ directory })
    cleanups.push(after)
    after.board.recover()

    const state = after.board.getState()
    const expectedOrder = [...takesBefore].sort((left, right) =>
      left.createdAt.localeCompare(right.createdAt),
    )
    expect(state.queue.runningTakeIds).toEqual(expectedOrder.slice(0, 3).map((take) => take.id))
    expect(state.queue.queuedTakeIds).toEqual(expectedOrder.slice(3).map((take) => take.id))
    expect(state.takes.filter((take) => take.status === 'generating')).toHaveLength(3)
    const interrupted = state.scenes.find((candidate) => candidate.status !== 'ready')!
    expect(interrupted).toMatchObject({ status: 'failed', failure: { kind: 'interrupted' } })
  })

  it('turns a crash inside the split loop into a failure that can be retried', async () => {
    // The store fails once, right after the LLM answers: an error outside the provider-error path.
    let breakStoreOnce = () => {}
    const testBoard = await createTestBoard({
      llmClient: {
        complete: async () => {
          breakStoreOnce()
          return '[]'
        },
      },
    })
    cleanups.push(testBoard)
    breakStoreOnce = () => {
      vi.spyOn(testBoard.store, 'update').mockImplementationOnce(() => {
        throw new Error('disk full')
      })
    }
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const scene = testBoard.board.createScene(SAMPLE_SCENE_TEXT)
      await testBoard.board.whenIdle()
      expect(testBoard.board.getState().scenes[0]).toMatchObject({
        id: scene.id,
        status: 'failed',
        split: null,
        failure: { kind: 'interrupted' },
      })
    } finally {
      consoleError.mockRestore()
    }
  })

  it('announces every change as an event', async () => {
    const testBoard = await createTestBoard()
    cleanups.push(testBoard)
    const types: string[] = []
    testBoard.board.events.subscribe((event) => types.push(event.type))

    testBoard.board.createScene(SAMPLE_SCENE_TEXT)
    await testBoard.board.whenIdle()

    expect(types[0]).toBe('scene')
    expect(types).toContain('shot')
    expect(types.at(-1)).toBe('scene')
  })
})
