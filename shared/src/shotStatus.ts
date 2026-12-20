import type { Shot, Take, TakeStatus } from './domain.ts'
import { ACTIVE_TAKES_PER_SHOT_MAX } from './limits.ts'
import { pluralUk } from './messages.ts'

/** Card status, derived from takes so it can never disagree with them. */
export type ShotStatus = 'idle' | 'queued' | 'generating' | 'ready' | 'error'

/**
 * generating > queued > ready (any usable take) > error (takes exist, none usable) > idle.
 * "error" therefore means "nothing to pick here, act"; a failed extra take next to good ones
 * shows only on its own thumbnail.
 */
export function deriveShotStatus(takes: readonly { status: TakeStatus }[]): ShotStatus {
  if (takes.some((take) => take.status === 'generating')) return 'generating'
  if (takes.some((take) => take.status === 'queued')) return 'queued'
  if (takes.some((take) => take.status === 'done')) return 'ready'
  if (takes.length > 0) return 'error'
  return 'idle'
}

/** Queued or generating: the take is still in work. */
export function isTakeActive(take: { status: TakeStatus }): boolean {
  return take.status === 'queued' || take.status === 'generating'
}

export function countActiveTakes(takes: readonly { status: TakeStatus }[]): number {
  return takes.filter(isTakeActive).length
}

/**
 * A take reads the shot when it starts generating, so an edit while takes are in work would change
 * some of them and not others. The shot is locked until they finish.
 */
export const SHOT_LOCKED_MESSAGE =
  'Кадр зараз генерується. Редагувати його можна, коли дублі в роботі завершаться.'

export const TAKE_LIMIT_MESSAGE = `У кадрі вже ${ACTIVE_TAKES_PER_SHOT_MAX} ${pluralUk(ACTIVE_TAKES_PER_SHOT_MAX, ['дубль', 'дублі', 'дублів'])} в роботі. Новий можна додати, коли один із них завершиться.`

export function groupTakesByShot<T extends Pick<Take, 'shotId'>>(
  takes: readonly T[],
): Map<string, T[]> {
  const byShot = new Map<string, T[]>()
  for (const take of takes) {
    const list = byShot.get(take.shotId)
    if (list) list.push(take)
    else byShot.set(take.shotId, [take])
  }
  return byShot
}

/** Shots of one scene in cut order. */
export function shotsOfScene<T extends Pick<Shot, 'sceneId' | 'number'>>(
  shots: readonly T[],
  sceneId: string,
): T[] {
  return shots
    .filter((shot) => shot.sceneId === sceneId)
    .sort((left, right) => left.number - right.number)
}
