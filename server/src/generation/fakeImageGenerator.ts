import { sleep as realSleep } from '../sleep.ts'

export interface ImageGenerationRequest {
  takeId: string
  prompt: string
}

/** Anything that turns a prompt into an image URL; rejects with a human-readable reason. */
export type ImageGenerator = (request: ImageGenerationRequest) => Promise<{ imageUrl: string }>

/** The numbers from the brief: 5–20 s per image, about 1 in 5 fails. */
export const FAKE_GENERATION = {
  minDelayMilliseconds: 5_000,
  maxDelayMilliseconds: 20_000,
  failureRate: 0.2,
} as const

export interface FakeImageGeneratorOptions {
  minDelayMilliseconds?: number
  maxDelayMilliseconds?: number
  /** 0..1, chance that a generation fails. */
  failureRate?: number
  random?: () => number
  sleep?: (milliseconds: number) => Promise<void>
}

/** Plausible reasons a real image model fails, shown on the take. */
export const FAKE_FAILURE_REASONS = [
  'Модель не відповіла вчасно',
  'Спрацював контент-фільтр',
  'Бракує пам’яті GPU',
] as const

export class ImageGenerationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImageGenerationError'
  }
}

/** Behaves like a real generator: random 5–20 s, ~1 in 5 fails, otherwise a placeholder image. */
export function createFakeImageGenerator({
  minDelayMilliseconds = FAKE_GENERATION.minDelayMilliseconds,
  maxDelayMilliseconds = FAKE_GENERATION.maxDelayMilliseconds,
  failureRate = FAKE_GENERATION.failureRate,
  random = Math.random,
  sleep = realSleep,
}: FakeImageGeneratorOptions = {}): ImageGenerator {
  return async ({ takeId }) => {
    await sleep(minDelayMilliseconds + random() * (maxDelayMilliseconds - minDelayMilliseconds))
    if (random() < failureRate) {
      const reason =
        FAKE_FAILURE_REASONS[Math.floor(random() * FAKE_FAILURE_REASONS.length)] ??
        FAKE_FAILURE_REASONS[0]
      throw new ImageGenerationError(reason)
    }
    // Seeded by the take id: the same take always shows the same picture, a new take a new one.
    return { imageUrl: `https://picsum.photos/seed/${encodeURIComponent(takeId)}/360/640` }
  }
}
