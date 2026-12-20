import { describe, expect, it } from 'vitest'
import type { QueueSnapshot } from '@storyboard/shared'
import { GenerationQueue } from '../src/generation/generationQueue.ts'
import { controlledGenerator, flushPromises } from './support/controlledGenerator.ts'

function setup(concurrency = 3) {
  const generator = controlledGenerator()
  const events: string[] = []
  const snapshots: QueueSnapshot[] = []
  const queue = new GenerationQueue({
    concurrency,
    generate: generator.generate,
    hooks: {
      onStart: (takeId) => {
        events.push(`start ${takeId}`)
        return `prompt for ${takeId}`
      },
      onDone: (takeId, imageUrl) => events.push(`done ${takeId} ${imageUrl}`),
      onError: (takeId, reason) => events.push(`error ${takeId} ${reason}`),
      onChange: (snapshot) => snapshots.push(snapshot),
    },
    log: () => {},
  })
  return { queue, generator, events, snapshots }
}

const takeIds = (count: number) => Array.from({ length: count }, (_, index) => `t${index + 1}`)

describe('GenerationQueue', () => {
  it('drops removed waiting takes and lets running ones finish', async () => {
    const { queue, generator, events } = setup()
    queue.enqueue(...takeIds(5))

    queue.remove('t1', 't4')

    expect(queue.snapshot()).toMatchObject({
      runningTakeIds: ['t1', 't2', 't3'],
      queuedTakeIds: ['t5'],
    })
    generator.succeed('t1')
    await flushPromises()
    expect(events).toContain('start t5')
    expect(events).not.toContain('start t4')
  })

  it('runs 3 of 9 takes at once and keeps the rest waiting in order', () => {
    const { queue } = setup()
    takeIds(9).forEach((takeId) => queue.enqueue(takeId))

    expect(queue.snapshot()).toEqual({
      concurrency: 3,
      runningTakeIds: ['t1', 't2', 't3'],
      queuedTakeIds: ['t4', 't5', 't6', 't7', 't8', 't9'],
    })
  })

  it('starts the next waiting take (FIFO) as soon as one finishes', async () => {
    const { queue, generator } = setup()
    takeIds(9).forEach((takeId) => queue.enqueue(takeId))

    generator.succeed('t2')
    await flushPromises()

    expect(queue.snapshot().runningTakeIds).toEqual(['t1', 't3', 't4'])
    expect(queue.snapshot().queuedTakeIds[0]).toBe('t5')
  })

  it('isolates a failure: the take is marked failed, the slot is freed, others continue', async () => {
    const { queue, generator, events } = setup()
    takeIds(5).forEach((takeId) => queue.enqueue(takeId))

    generator.fail('t1', 'Спрацював контент-фільтр')
    await flushPromises()
    generator.succeed('t2')
    await flushPromises()

    expect(events).toContain('error t1 Спрацював контент-фільтр')
    expect(events).toContain('done t2 https://img/t2')
    expect(queue.snapshot().runningTakeIds).toEqual(['t3', 't4', 't5'])
  })

  it('never exceeds the limit across a whole run with random finishing order', async () => {
    const { queue, generator } = setup()
    takeIds(20).forEach((takeId) => queue.enqueue(takeId))
    let round = 0
    while (generator.pending.size > 0) {
      const running = [...generator.pending.keys()]
      const victim = running[round % running.length]!
      if (round % 4 === 0) generator.fail(victim)
      else generator.succeed(victim)
      round += 1
      await flushPromises()
      expect(queue.snapshot().runningTakeIds.length).toBeLessThanOrEqual(3)
    }
    await queue.whenIdle()
    expect(generator.peakActive).toBe(3)
    expect(round).toBe(20)
  })

  it('passes the prompt returned when the job starts to the generator', () => {
    const { queue, generator } = setup()
    queue.enqueue('t1')
    expect(generator.pending.get('t1')?.prompt).toBe('prompt for t1')
  })

  it('announces a batch of takes with one change', () => {
    const { queue, snapshots } = setup()
    queue.enqueue(...takeIds(5), 't1')
    expect(snapshots).toEqual([
      { concurrency: 3, runningTakeIds: ['t1', 't2', 't3'], queuedTakeIds: ['t4', 't5'] },
    ])
  })

  it('ignores a take that is already queued or running', () => {
    const { queue } = setup(1)
    queue.enqueue('t1')
    queue.enqueue('t2')
    queue.enqueue('t1')
    queue.enqueue('t2')
    expect(queue.snapshot()).toMatchObject({ runningTakeIds: ['t1'], queuedTakeIds: ['t2'] })
  })

  it('keeps going when a hook throws', async () => {
    const generator = controlledGenerator()
    const queue = new GenerationQueue({
      concurrency: 1,
      generate: generator.generate,
      hooks: {
        onStart: (takeId) => takeId,
        onDone: () => {
          throw new Error('disk full')
        },
        onError: () => {},
        onChange: () => {},
      },
      log: () => {},
    })
    queue.enqueue('t1')
    queue.enqueue('t2')
    generator.succeed('t1')
    await flushPromises()
    expect(queue.snapshot().runningTakeIds).toEqual(['t2'])
  })

  it('skips a take whose start hook returns null', async () => {
    const generator = controlledGenerator()
    const queue = new GenerationQueue({
      concurrency: 1,
      generate: generator.generate,
      hooks: {
        onStart: (takeId) => (takeId === 'gone' ? null : takeId),
        onDone: () => {},
        onError: () => {},
        onChange: () => {},
      },
    })
    queue.enqueue('gone')
    queue.enqueue('t2')
    await flushPromises()
    expect([...generator.pending.keys()]).toEqual(['t2'])
  })
})
