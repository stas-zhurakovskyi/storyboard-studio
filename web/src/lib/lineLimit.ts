import {
  SHOT_DURATION_MAX_SECONDS,
  WORDS_PER_SECOND,
  maxWordCountForDuration,
  minDurationForWordCount,
  wordsUk,
} from '@storyboard/shared'

const MAX_WORDS_IN_LONGEST_SHOT = maxWordCountForDuration(SHOT_DURATION_MAX_SECONDS)

/** Live hint in the shot editor when the line does not fit; null when it fits. */
export function lineTooLongHint(wordCount: number, durationSeconds: number): string | null {
  const maxWordCount = maxWordCountForDuration(durationSeconds)
  if (wordCount <= maxWordCount) return null
  const neededDuration = minDurationForWordCount(wordCount)
  if (neededDuration === null) {
    return `Скоротіть репліку до ${wordsUk(MAX_WORDS_IN_LONGEST_SHOT)} — стільки вміщує найдовший кадр (${SHOT_DURATION_MAX_SECONDS} с). Довшу репліку краще розбити на кілька кадрів.`
  }
  return `Скоротіть репліку до ${wordsUk(maxWordCount)} або збільште тривалість до ${neededDuration} с.`
}

/** Standing hint under the line field in the shot editor. */
export const LINE_LIMIT_HINT = `Ліміт: тривалість × ${String(WORDS_PER_SECOND).replace('.', ',')} слова.`
