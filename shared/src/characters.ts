import { z } from 'zod'
import {
  CHARACTER_DESCRIPTION_MAX_LENGTH,
  CHARACTER_NAME_MAX_LENGTH,
  CHARACTERS_MAX_COUNT,
} from './limits.ts'

export const characterSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  look: z.string(),
  outfit: z.string(),
})
export type Character = z.infer<typeof characterSchema>
export type CharacterId = Character['id']

const characterFields = {
  name: z
    .string()
    .trim()
    .min(1, 'Вкажіть ім’я персонажа.')
    .max(
      CHARACTER_NAME_MAX_LENGTH,
      `Ім’я задовге: максимум ${CHARACTER_NAME_MAX_LENGTH} символів.`,
    ),
  look: z
    .string()
    .trim()
    .min(1, 'Опишіть зовнішність: вік, волосся, очі.')
    .max(
      CHARACTER_DESCRIPTION_MAX_LENGTH,
      `Опис зовнішності задовгий: максимум ${CHARACTER_DESCRIPTION_MAX_LENGTH} символів.`,
    ),
  outfit: z
    .string()
    .trim()
    .min(1, 'Опишіть, у що персонаж вдягнений.')
    .max(
      CHARACTER_DESCRIPTION_MAX_LENGTH,
      `Опис одягу задовгий: максимум ${CHARACTER_DESCRIPTION_MAX_LENGTH} символів.`,
    ),
}

export const createCharacterRequestSchema = z.object(characterFields)
export type CreateCharacterRequest = z.infer<typeof createCharacterRequestSchema>

export const editCharacterRequestSchema = createCharacterRequestSchema
  .partial()
  .refine((body) => Object.values(body).some((value) => value !== undefined), 'Немає що зберігати.')
export type EditCharacterRequest = z.infer<typeof editCharacterRequestSchema>

export const CHARACTERS_FULL_MESSAGE = `У системі вже ${CHARACTERS_MAX_COUNT} персонажів, це максимум: кожного Gemini отримує в промпті.`

/** Gemini matches script names case-insensitively, so two characters may not share one. */
export function duplicateCharacterName(
  characters: readonly Character[],
  name: string,
  exceptId?: CharacterId,
): Character | undefined {
  const wanted = name.trim().toUpperCase()
  return characters.find(
    (character) => character.id !== exceptId && character.name.toUpperCase() === wanted,
  )
}

export function duplicateCharacterNameMessage(name: string): string {
  return `Персонаж «${name.trim()}» уже є. Дайте інше ім’я, щоб Gemini їх не сплутав.`
}

export function findCharacter(
  characters: readonly Character[],
  id: CharacterId,
): Character | undefined {
  return characters.find((character) => character.id === id)
}

/** "Maya" for a known id, the raw id otherwise (so messages never print "undefined"). */
export function characterName(characters: readonly Character[], id: CharacterId): string {
  return findCharacter(characters, id)?.name ?? id
}
