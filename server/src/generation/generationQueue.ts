import type { QueueSnapshot } from '@storyboard/shared'
import type { ImageGenerator } from './fakeImageGenerator.ts'

export interface GenerationQueueHooks {
  /**
   * The take leaves the queue: mark it generating and return the prompt built from the shot
   * as it is now (edits made while queued are picked up). Null skips a take that is gone.
   */
  onStart(takeId: string): string | null
  onDone(takeId: string, imageUrl: string): void
  onError(takeId: string, reason: string): void
  onChange(snapshot: QueueSnapshot): void
}

/** The brief's limit: at most 3 images are generated at the same time. */
export const GENERATION_CONCURRENCY = 3

export interface GenerationQueueOptions {
  concurrency: number
  generate: ImageGenerator
  hooks: GenerationQueueHooks
  log?: (message: string, error?: unknown) => void
}

/**
 * FIFO queue with a hard limit of `concurrency` generations at a time. A failing generation
 * only marks its own take as failed: errors never escape a job, and every finished job (done
 * or failed) frees its slot and starts the next one.
 */
export class GenerationQueue {
  private readonly waiting: string[] = []
  private readonly running = new Set<string>()
  private readonly idleWaiters: Array<() => void> = []

  private readonly options: GenerationQueueOptions

  constructor(options: GenerationQueueOptions) {
    this.options = options
  }

  /** Adds takes in order; one change notification for the whole batch. */
  enqueue(...takeIds: string[]): void {
    const added = takeIds.filter(
      (takeId, index) =>
        !this.running.has(takeId) &&
        !this.waiting.includes(takeId) &&
        takeIds.indexOf(takeId) === index,
    )
    if (added.length === 0) return
    this.waiting.push(...added)
    this.pump()
    this.options.hooks.onChange(this.snapshot())
  }

  /** Drops waiting takes (their scene was deleted). Running ones finish; their result is ignored. */
  remove(...takeIds: string[]): void {
    const removing = new Set(takeIds)
    const kept = this.waiting.filter((takeId) => !removing.has(takeId))
    if (kept.length === this.waiting.length) return
    this.waiting.splice(0, this.waiting.length, ...kept)
    this.options.hooks.onChange(this.snapshot())
    if (this.running.size === 0 && this.waiting.length === 0) {
      this.idleWaiters.splice(0).forEach((resolve) => resolve())
    }
  }

  snapshot(): QueueSnapshot {
    return {
      concurrency: this.options.concurrency,
      runningTakeIds: [...this.running],
      queuedTakeIds: [...this.waiting],
    }
  }

  /** Resolves once nothing is running or waiting (used by tests and graceful shutdown). */
  whenIdle(): Promise<void> {
    if (this.running.size === 0 && this.waiting.length === 0) return Promise.resolve()
    return new Promise((resolve) => this.idleWaiters.push(resolve))
  }

  private pump(): void {
    while (this.running.size < this.options.concurrency && this.waiting.length > 0) {
      const takeId = this.waiting.shift()!
      this.running.add(takeId)
      void this.run(takeId)
    }
  }

  private async run(takeId: string): Promise<void> {
    const { hooks, generate } = this.options
    try {
      const prompt = this.guard('onStart', () => hooks.onStart(takeId))
      if (prompt === null || prompt === undefined) return
      let imageUrl: string
      try {
        ;({ imageUrl } = await generate({ takeId, prompt }))
      } catch (error) {
        this.guard('onError', () =>
          hooks.onError(takeId, error instanceof Error ? error.message : String(error)),
        )
        return
      }
      this.guard('onDone', () => hooks.onDone(takeId, imageUrl))
    } finally {
      this.running.delete(takeId)
      this.pump()
      this.options.hooks.onChange(this.snapshot())
      if (this.running.size === 0 && this.waiting.length === 0) {
        this.idleWaiters.splice(0).forEach((resolve) => resolve())
      }
    }
  }

  /** A broken hook (e.g. storage) must not stall the queue. */
  private guard<T>(hookName: string, call: () => T): T | undefined {
    try {
      return call()
    } catch (error) {
      ;(this.options.log ?? console.error)(`GenerationQueue: ${hookName} failed`, error)
      return undefined
    }
  }
}
