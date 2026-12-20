/**
 * Single source of truth for the shot rules. The LLM prompt, the server-side validator
 * and the live hints in the shot editor all read these numbers.
 */
export const SHOT_DURATION_MIN_SECONDS = 2
export const SHOT_DURATION_MAX_SECONDS = 6
export const WORDS_PER_SECOND = 2.5

export const SCENE_TEXT_MIN_LENGTH = 20
export const SCENE_TEXT_MAX_LENGTH = 10_000
export const SHOT_ACTION_MAX_LENGTH = 500
export const LINE_TEXT_MAX_LENGTH = 500
/** Place, time and light of a shot: one phrase, e.g. "rooftop restaurant, evening, city lights". */
export const SHOT_SETTING_MAX_LENGTH = 200
/** How the look differs from the character sheet in this shot; usually empty. */
export const SHOT_VISUAL_NOTES_MAX_LENGTH = 300

/** First answer plus up to two repair requests ("максимум 2 спроби" read as two retries). */
export const MAX_SPLIT_ATTEMPTS = 3

export const ALLOWED_SHOT_DURATIONS: readonly number[] = Array.from(
  { length: SHOT_DURATION_MAX_SECONDS - SHOT_DURATION_MIN_SECONDS + 1 },
  (_, index) => SHOT_DURATION_MIN_SECONDS + index,
)

export function isAllowedDuration(durationSeconds: number): boolean {
  return (
    Number.isInteger(durationSeconds) &&
    durationSeconds >= SHOT_DURATION_MIN_SECONDS &&
    durationSeconds <= SHOT_DURATION_MAX_SECONDS
  )
}

/** "Words ≤ duration × 2.5": 2 s → 5, 3 s → 7, 4 s → 10, 5 s → 12, 6 s → 15. */
export function maxWordCountForDuration(durationSeconds: number): number {
  return Math.floor(durationSeconds * WORDS_PER_SECOND)
}

/** Shortest allowed duration that fits the line, or null when even the longest shot is too short. */
export function minDurationForWordCount(wordCount: number): number | null {
  return (
    ALLOWED_SHOT_DURATIONS.find((duration) => maxWordCountForDuration(duration) >= wordCount) ??
    null
  )
}

/**
 * A word is a whitespace-separated token with at least one letter or digit:
 * "weren't" = 1, "board-meeting" = 1, a lone "—" or "..." = 0.
 */
export function splitWords(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token))
}

export function countWords(text: string): number {
  return splitWords(text).length
}

/** Character sheet: the name Gemini looks for in the scene, the look and outfit every take prompt gets. */
export const CHARACTER_NAME_MAX_LENGTH = 40
export const CHARACTER_DESCRIPTION_MAX_LENGTH = 200
/** Every character goes into every split prompt, so the list stays short. */
export const CHARACTERS_MAX_COUNT = 12

/**
 * Takes of one shot that may wait in the queue or generate at the same time: a click spree on
 * "Ще дубль" cannot flood the shared queue and hold back every other shot.
 */
export const ACTIVE_TAKES_PER_SHOT_MAX = 2
