import { useSyncExternalStore } from 'react'

// One shared second-by-second clock for every live timer on the page.
let currentTime = Date.now()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | undefined

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    currentTime = Date.now()
    timer = setInterval(() => {
      currentTime = Date.now()
      listeners.forEach((notify) => notify())
    }, 1000)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) clearInterval(timer)
  }
}

const subscribeNever = () => () => {}
const getCurrentTime = () => currentTime

/** Current time, re-rendering every second while `enabled` (for live timers). */
export function useNow(enabled: boolean): number {
  return useSyncExternalStore(enabled ? subscribe : subscribeNever, getCurrentTime)
}

/** Seconds since `startedAt` (ISO), live every second; 0 when there is no start. */
export function useElapsedSeconds(startedAt: string | null): number {
  const now = useNow(startedAt !== null)
  return startedAt === null ? 0 : (now - Date.parse(startedAt)) / 1000
}
