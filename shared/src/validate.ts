import type { Character } from './characters.ts'
import type { Issue, ShotLine } from './domain.ts'
import { countWords, isAllowedDuration, maxWordCountForDuration } from './limits.ts'

/**
 * The parts of a shot that the rules look at. The server checks LLM answers and saved edits with
 * them, the shot editor checks as the producer types.
 */
export interface ShotContent {
  duration: number
  characters: readonly string[]
  line: ShotLine | null
}

/** Duration, known characters and "words ≤ duration × 2.5" for one shot. */
export function validateShotContent(
  shot: ShotContent,
  characters: readonly Character[],
  shotNumber: number | null,
): Issue[] {
  const issues: Issue[] = []
  const knownIds = new Set(characters.map((character) => character.id))

  if (!isAllowedDuration(shot.duration)) {
    issues.push({
      shotNumber,
      field: 'duration',
      code: 'duration_range',
      details: { duration: shot.duration },
    })
  }
  for (const characterId of shot.characters) {
    if (!knownIds.has(characterId)) {
      issues.push({
        shotNumber,
        field: 'characters',
        code: 'unknown_character',
        details: { characterId },
      })
    }
  }
  if (shot.line) {
    if (!knownIds.has(shot.line.speaker)) {
      issues.push({
        shotNumber,
        field: 'line.speaker',
        code: 'unknown_speaker',
        details: { speaker: shot.line.speaker },
      })
    }
    const wordCount = countWords(shot.line.text)
    const maxWordCount = maxWordCountForDuration(shot.duration)
    if (isAllowedDuration(shot.duration) && wordCount > maxWordCount) {
      issues.push({
        shotNumber,
        field: 'line.text',
        code: 'line_too_long',
        details: { speaker: shot.line.speaker, wordCount, maxWordCount, duration: shot.duration },
      })
    }
  }
  return issues
}
