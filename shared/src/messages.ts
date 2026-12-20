import { type Character, characterName } from './characters.ts'
import type { Issue } from './domain.ts'
import { SHOT_DURATION_MAX_SECONDS, SHOT_DURATION_MIN_SECONDS } from './limits.ts'

/** Ukrainian plural: pluralUk(1, ['слово', 'слова', 'слів']) → "слово", 3 → "слова", 5 → "слів". */
export function pluralUk(
  count: number,
  forms: readonly [one: string, few: string, many: string],
): string {
  const lastTwo = Math.abs(count) % 100
  const last = lastTwo % 10
  if (lastTwo >= 11 && lastTwo <= 14) return forms[2]
  if (last === 1) return forms[0]
  if (last >= 2 && last <= 4) return forms[1]
  return forms[2]
}

export function wordsUk(count: number): string {
  return `${count} ${pluralUk(count, ['слово', 'слова', 'слів'])}`
}

/**
 * Explanation for the producer (Ukrainian, says what is wrong in her terms). With
 * withShotPrefix: false the "Кадр N: " prefix is left out (for lists already grouped by shot).
 */
export function issueToUserText(
  issue: Issue,
  characters: readonly Character[],
  { withShotPrefix = true }: { withShotPrefix?: boolean } = {},
): string {
  const text = issueUserBody(issue, characters)
  if (withShotPrefix && issue.shotNumber !== null && continuesShotPrefix(issue)) {
    return `Кадр ${issue.shotNumber}: ${text}`
  }
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Whether the producer text reads as a continuation of "Кадр N: ". */
function continuesShotPrefix(issue: Issue): boolean {
  switch (issue.code) {
    case 'invalid_json':
    case 'empty':
    case 'numbering':
      return false
    case 'dialogue_mismatch':
      return Boolean(issue.details.receivedText)
    default:
      return true
  }
}

function issueUserBody(issue: Issue, characters: readonly Character[]): string {
  const details = issue.details
  const name = (id: string | number | undefined) => characterName(characters, String(id ?? ''))
  switch (issue.code) {
    case 'invalid_json':
      return 'Gemini відповів звичайним текстом замість JSON.'
    case 'invalid_shape':
      return `у відповіді бракує або зіпсоване поле «${issue.field || 'shots'}».`
    case 'empty':
      return 'Gemini не повернув жодного кадру.'
    case 'duration_range':
      return `тривалість ${details.duration} с, а має бути ціле число від ${SHOT_DURATION_MIN_SECONDS} до ${SHOT_DURATION_MAX_SECONDS} с.`
    case 'unknown_character':
      return `у кадрі «${details.characterId}», якого немає серед відомих персонажів (${characters.map((character) => character.name).join(', ')}).`
    case 'unknown_speaker':
      return `репліку віддано невідомому персонажу «${details.speaker}».`
    case 'line_too_long':
      return `репліка ${name(details.speaker)} — ${wordsUk(Number(details.wordCount))}, а в ${details.duration} с вміщується ${details.maxWordCount}.`
    case 'numbering':
      return `Кадри пронумеровано з пропуском: на ${details.expected}-му місці стоїть номер ${details.received}.`
    case 'unknown_script_speaker':
      return details.similarName
        ? `у сценарії говорить «${details.speakerName}», а такого персонажа немає в довіднику. Схоже на одруківку: виправте ім’я на «${String(details.similarName).toUpperCase()}».`
        : `у сценарії говорить «${details.speakerName}», а такого персонажа немає в довіднику (${characters.map((character) => character.name).join(', ')}). Додайте його в довідник або перекажіть репліку дією.`
    case 'dialogue_mismatch':
      return details.receivedText
        ? `репліка ${name(details.speaker)} не збігається зі сценарієм: очікувалось «…${details.expectedText || 'кінець репліки'}…», а Gemini написав «…${details.receivedText}…».`
        : `Частину репліки ${name(details.speaker)} загублено: «…${details.expectedText}…».`
  }
}
