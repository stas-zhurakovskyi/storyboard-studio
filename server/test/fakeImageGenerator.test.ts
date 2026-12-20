import { describe, expect, it, vi } from 'vitest'
import {
  FAKE_FAILURE_REASONS,
  createFakeImageGenerator,
} from '../src/generation/fakeImageGenerator.ts'

function generatorWith(randomValues: number[]) {
  const sleep = vi.fn(async (_milliseconds: number) => {})
  const random = vi.fn(() => randomValues.shift() ?? 0.5)
  const generate = createFakeImageGenerator({
    minDelayMilliseconds: 5000,
    maxDelayMilliseconds: 20000,
    failureRate: 0.2,
    random,
    sleep,
  })
  return { generate, sleep }
}

describe('fake image generator', () => {
  it('waits a random time within 5–20 s', async () => {
    const low = generatorWith([0, 0.9])
    await low.generate({ takeId: 'a', prompt: '' })
    expect(low.sleep).toHaveBeenCalledWith(5000)

    const high = generatorWith([0.999, 0.9])
    await high.generate({ takeId: 'a', prompt: '' })
    expect(high.sleep.mock.calls[0]![0]).toBeCloseTo(19985, 0)
  })

  it('returns a picsum placeholder seeded by the take id', async () => {
    const { generate } = generatorWith([0.5, 0.2])
    await expect(generate({ takeId: 'take_42', prompt: '' })).resolves.toEqual({
      imageUrl: 'https://picsum.photos/seed/take_42/360/640',
    })
  })

  it('fails when the roll is under the failure rate, with a readable reason', async () => {
    const { generate } = generatorWith([0.5, 0.19, 0.4])
    await expect(generate({ takeId: 'a', prompt: '' })).rejects.toThrow(FAKE_FAILURE_REASONS[1])
  })

  it('fails about one time in five with the real random', async () => {
    const generate = createFakeImageGenerator({
      minDelayMilliseconds: 0,
      maxDelayMilliseconds: 0,
      failureRate: 0.2,
      sleep: async () => {},
    })
    const results = await Promise.allSettled(
      Array.from({ length: 2000 }, () => generate({ takeId: 'x', prompt: '' })),
    )
    const failureShare =
      results.filter((result) => result.status === 'rejected').length / results.length
    expect(failureShare).toBeGreaterThan(0.15)
    expect(failureShare).toBeLessThan(0.25)
  })
})
