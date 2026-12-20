import type { ImageGenerator } from '../../src/generation/fakeImageGenerator.ts'

interface PendingGeneration {
  prompt: string
  resolve: (imageUrl: string) => void
  reject: (reason: string) => void
}

/** A generator whose jobs finish only when the test says so: deterministic, no timers. */
export function controlledGenerator() {
  const pending = new Map<string, PendingGeneration>()
  let active = 0
  let peakActive = 0

  const generate: ImageGenerator = ({ takeId, prompt }) =>
    new Promise((resolve, reject) => {
      active += 1
      peakActive = Math.max(peakActive, active)
      const settle = () => {
        active -= 1
        pending.delete(takeId)
      }
      pending.set(takeId, {
        prompt,
        resolve: (imageUrl) => {
          settle()
          resolve({ imageUrl })
        },
        reject: (reason) => {
          settle()
          reject(new Error(reason))
        },
      })
    })

  return {
    generate,
    pending,
    get peakActive() {
      return peakActive
    },
    succeed(takeId: string, imageUrl = `https://img/${takeId}`) {
      const job = pending.get(takeId)
      if (!job) throw new Error(`${takeId} is not generating`)
      job.resolve(imageUrl)
    },
    fail(takeId: string, reason = 'Модель не відповіла вчасно') {
      const job = pending.get(takeId)
      if (!job) throw new Error(`${takeId} is not generating`)
      job.reject(reason)
    },
  }
}

/** Lets promise callbacks (job completion → pump) run. */
export const flushPromises = () => new Promise((resolve) => setImmediate(resolve))
