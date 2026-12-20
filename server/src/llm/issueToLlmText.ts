import {
  type Character,
  type Issue,
  SHOT_DURATION_MAX_SECONDS,
  SHOT_DURATION_MIN_SECONDS,
  maxWordCountForDuration,
} from '@storyboard/shared'

const MAX_WORDS_IN_LONGEST_SHOT = maxWordCountForDuration(SHOT_DURATION_MAX_SECONDS)

/** Instruction for the LLM repair request (English, actionable). */
export function issueToLlmText(issue: Issue, characters: readonly Character[]): string {
  const shot = issue.shotNumber === null ? '' : `Shot ${issue.shotNumber}: `
  const knownIds = characters.map((character) => `"${character.id}"`).join(', ')
  const details = issue.details
  switch (issue.code) {
    case 'invalid_json':
      return `The response is not valid JSON (${details.message}). Return only the JSON object.`
    case 'invalid_shape':
      return `${shot}field "${issue.field || '(root)'}" is invalid: ${details.message}.`
    case 'empty':
      return 'The shots list is empty. Split the whole scene into shots.'
    case 'duration_range':
      return `${shot}duration is ${details.duration}; it must be a whole number of seconds from ${SHOT_DURATION_MIN_SECONDS} to ${SHOT_DURATION_MAX_SECONDS}.`
    case 'unknown_character':
      return `${shot}"${details.characterId}" is not in the character list. Use only ${knownIds}; describe anyone else (e.g. a waiter) in "action" instead.`
    case 'unknown_speaker':
      return `${shot}line speaker "${details.speaker}" is not in the character list. Use only ${knownIds}.`
    case 'line_too_long':
      return `${shot}the line has ${details.wordCount} words, but a ${details.duration}-second shot fits at most ${details.maxWordCount}. Increase the duration or split the line across consecutive shots, keeping the exact words (a ${SHOT_DURATION_MAX_SECONDS}-second shot fits at most ${MAX_WORDS_IN_LONGEST_SHOT}).`
    case 'numbering':
      return `Shot numbers must go 1, 2, 3… without gaps; position ${details.expected} has number ${details.received}.`
    case 'unknown_script_speaker':
      return `The script gives lines to "${details.speakerName}", who is not in the character list. This is a problem of the script, not of your answer: keep those words in "action" and never give them to another character.`
    case 'dialogue_mismatch':
      return `${shot}the lines of "${details.speaker}" do not match the script word for word. Expected "…${details.expectedText || '(no more words)'}…", got "…${details.receivedText || '(nothing)'}…". Use the script's exact words in order, split across shots if needed; do not paraphrase, shorten, reorder or add lines.`
  }
}
