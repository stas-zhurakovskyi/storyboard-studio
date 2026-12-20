import type { Character, Issue, IssueCode } from '../src/index.ts'

/** The character sheet from the assignment (also server/data/characters.json). */
export const SAMPLE_CHARACTERS: Character[] = [
  {
    id: 'maya',
    name: 'Maya',
    look: '28, long dark wavy hair, brown eyes',
    outfit: 'red silk slip dress',
  },
  {
    id: 'claire',
    name: 'Claire',
    look: '30, short ash-blonde bob, grey eyes',
    outfit: 'grey suit, white shirt',
  },
]

/** One example of every validation issue, for message and advice tests. */
export const ISSUE_EXAMPLES: Record<IssueCode, Issue> = {
  unknown_script_speaker: {
    shotNumber: null,
    field: 'line.speaker',
    code: 'unknown_script_speaker',
    details: { speakerName: 'CLAIR', similarName: 'Claire' },
  },
  invalid_json: {
    shotNumber: null,
    field: '',
    code: 'invalid_json',
    details: { message: 'Unexpected token S' },
  },
  invalid_shape: {
    shotNumber: 3,
    field: 'action',
    code: 'invalid_shape',
    details: { message: 'Required' },
  },
  empty: { shotNumber: null, field: 'shots', code: 'empty', details: {} },
  duration_range: {
    shotNumber: 2,
    field: 'duration',
    code: 'duration_range',
    details: { duration: 7 },
  },
  unknown_character: {
    shotNumber: 9,
    field: 'characters',
    code: 'unknown_character',
    details: { characterId: 'waiter' },
  },
  unknown_speaker: {
    shotNumber: 9,
    field: 'line.speaker',
    code: 'unknown_speaker',
    details: { speaker: 'waiter' },
  },
  line_too_long: {
    shotNumber: 4,
    field: 'line.text',
    code: 'line_too_long',
    details: { speaker: 'claire', wordCount: 19, maxWordCount: 15, duration: 6 },
  },
  numbering: {
    shotNumber: 5,
    field: 'number',
    code: 'numbering',
    details: { expected: 5, received: 6 },
  },
  dialogue_mismatch: {
    shotNumber: 8,
    field: 'line.text',
    code: 'dialogue_mismatch',
    details: { speaker: 'maya', expectedText: 'then tell me now', receivedText: 'so tell me now' },
  },
}
