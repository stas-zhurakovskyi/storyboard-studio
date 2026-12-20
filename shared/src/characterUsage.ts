import { type Character, type CharacterId } from './characters.ts'
import type { Scene, Shot } from './domain.ts'
import { pluralUk } from './messages.ts'

/** Scenes whose shots show the character or give it a line, in board order. */
export function scenesWithCharacter(
  characterId: CharacterId,
  scenes: readonly Scene[],
  shots: readonly Shot[],
): Scene[] {
  const sceneIds = new Set(
    shots
      .filter((shot) => shot.characters.includes(characterId) || shot.line?.speaker === characterId)
      .map((shot) => shot.sceneId),
  )
  return scenes.filter((scene) => sceneIds.has(scene.id))
}

export const CHARACTER_DELETE_DURING_SPLIT_MESSAGE = 'Зачекайте, поки Gemini розіб’є сцену.'

/**
 * Why the character cannot be deleted right now, or undefined when it can. Shots keep pointing at
 * the character (look in the take prompt, speaker of the line), so a character used in a scene
 * stays until that scene is closed; a running split would bring it back into new shots.
 */
export function characterDeleteBlocker(
  character: Character,
  scenes: readonly Scene[],
  shots: readonly Shot[],
): string | undefined {
  if (scenes.some((scene) => scene.status === 'splitting')) {
    return CHARACTER_DELETE_DURING_SPLIT_MESSAGE
  }
  const count = scenesWithCharacter(character.id, scenes, shots).length
  if (count === 0) return undefined
  return count === 1
    ? `${character.name} є в одній сцені. Щоб видалити, спершу закрийте її вкладку.`
    : `${character.name} є в ${count} ${pluralUk(count, ['сцені', 'сценах', 'сценах'])}. Щоб видалити, спершу закрийте їхні вкладки.`
}
