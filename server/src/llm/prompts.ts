import {
  type Character,
  type Issue,
  ALLOWED_SHOT_DURATIONS,
  SHOT_DURATION_MAX_SECONDS,
  SHOT_DURATION_MIN_SECONDS,
  SHOT_SETTING_MAX_LENGTH,
  SHOT_VISUAL_NOTES_MAX_LENGTH,
  WORDS_PER_SECOND,
  maxWordCountForDuration,
} from '@storyboard/shared'
import { issueToLlmText } from './issueToLlmText.ts'

export const SCENE_START_MARKER = '<<<SCENE'
export const SCENE_END_MARKER = 'SCENE>>>'

/** Rules use the same numbers as the validator (from @storyboard/shared). */
export function buildSystemInstruction(characters: readonly Character[]): string {
  const wordTable = ALLOWED_SHOT_DURATIONS.map(
    (duration) => `${duration} s → at most ${maxWordCountForDuration(duration)} words`,
  ).join('; ')

  return `You are a storyboard artist for a vertical (9:16) drama series. Split the scene into consecutive shots, the way an editor would cut it.

Rules (your answer is checked by code and sent back if any rule is broken):
1. Cover the whole scene in order. Number shots 1, 2, 3… without gaps.
2. Every shot lasts a whole number of seconds from ${SHOT_DURATION_MIN_SECONDS} to ${SHOT_DURATION_MAX_SECONDS}.
3. Dialogue must be copied from the script word for word: never paraphrase, shorten, merge or invent lines. One speaker per shot.
4. A line must fit its shot: at most duration × ${WORDS_PER_SECOND} words, rounded down (${wordTable}). Split a long speech across several consecutive shots at natural pauses, keeping the exact words.
5. "characters" lists only ids from the character list below, and only those visible in the frame. A speaker may be off-screen (for example a reaction shot of the listener); then the speaker is not in "characters".
6. People who are not in the character list (a waiter, passers-by) are described in "action" and never appear in "characters" or as a speaker.
7. "setting" is never empty: place, time of day and light, at most ${SHOT_SETTING_MAX_LENGTH} characters. Update it when the script moves in time (e.g. "LATER", "dark outside"); every later shot keeps the new setting.
8. "visualNotes": how a character looks different from the character sheet in this shot (e.g. wearing someone else's jacket), at most ${SHOT_VISUAL_NOTES_MAX_LENGTH} characters, otherwise "". Keep the change in every later shot where it still holds.
9. "shotSize" — vary the framing: an establishing wide shot, mediums and close-ups for dialogue, details for important objects.

Character list (use the "id" values):
${JSON.stringify(characters, null, 2)}

Answer with the JSON object only.`
}

export function buildSceneMessage(sceneText: string): string {
  return `Split this scene into shots.\n\n${SCENE_START_MARKER}\n${sceneText}\n${SCENE_END_MARKER}`
}

export function buildRepairMessage(
  issues: readonly Issue[],
  characters: readonly Character[],
): string {
  const list = issues
    .map((issue, index) => `${index + 1}. ${issueToLlmText(issue, characters)}`)
    .join('\n')
  return `Your previous answer failed validation:\n${list}\n\nReturn the complete corrected JSON with all shots, not only the fixed ones. Keep everything that was already correct.`
}

/** The test mock (server/test/support/mockLlmClient.ts) reads the scene back from the first user turn. */
export function extractSceneText(message: string): string | null {
  const start = message.indexOf(SCENE_START_MARKER)
  const end = message.lastIndexOf(SCENE_END_MARKER)
  if (start === -1 || end === -1 || end <= start) return null
  return message.slice(start + SCENE_START_MARKER.length, end).trim()
}
