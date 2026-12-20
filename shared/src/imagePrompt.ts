import { type Character, findCharacter } from './characters.ts'
import type { Shot, ShotSize } from './domain.ts'

const SHOT_SIZE_PHRASES: Record<ShotSize, string> = {
  wide: 'Wide shot',
  medium: 'Medium shot',
  close: 'Close-up',
  detail: 'Extreme close-up detail shot',
}

/**
 * Deterministic image prompt for a take: framing, setting, action, the look of everyone in
 * frame, then scene-specific changes (visualNotes win over the default outfit).
 * Also used by the board to tell that a picked take predates an edit.
 */
export function buildImagePrompt(
  shot: Pick<Shot, 'shotSize' | 'setting' | 'action' | 'characters' | 'visualNotes'>,
  characters: readonly Character[],
): string {
  const people = shot.characters
    .map((id) => findCharacter(characters, id))
    .filter((character): character is Character => character !== undefined)
    .map((character) => `${character.name}: ${character.look}; wearing ${character.outfit}.`)

  return [
    `${SHOT_SIZE_PHRASES[shot.shotSize]}, vertical 9:16 cinematic storyboard frame.`,
    shot.setting && `Setting: ${shot.setting}.`,
    shot.action,
    ...people,
    shot.visualNotes && `Note: ${shot.visualNotes}`,
  ]
    .filter(Boolean)
    .join('\n')
}
