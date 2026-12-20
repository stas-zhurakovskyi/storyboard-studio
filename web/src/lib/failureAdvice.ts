import {
  type Issue,
  SHOT_DURATION_MAX_SECONDS,
  maxWordCountForDuration,
  wordsUk,
} from '@storyboard/shared'

const MAX_WORDS_IN_LONGEST_SHOT = maxWordCountForDuration(SHOT_DURATION_MAX_SECONDS)

const FORMAT_ADVICE =
  'Gemini повернув відповідь у неправильному форматі. Це випадковий збій: натисніть «Змінити текст сцени», а там «Розбити на кадри». Текст можна не міняти.'

/** What the producer can change in the scene or the character list, per kind of problem. */
const ADVICE: Record<Issue['code'], string> = {
  invalid_json: FORMAT_ADVICE,
  invalid_shape: FORMAT_ADVICE,
  empty: FORMAT_ADVICE,
  numbering: FORMAT_ADVICE,
  unknown_character:
    'У кадр потрапив персонаж, якого немає в довіднику. Якщо він має бути в кадрах, додайте його в довідник персонажів. Якщо це масовка, напишіть її звичайними літерами («a nurse»): великими літерами в сценарії позначають персонажів.',
  unknown_speaker:
    'Репліка належить персонажу, якого немає в довіднику. Додайте його в довідник персонажів або перекажіть репліку дією, наприклад «The waiter asks if they need anything else».',
  line_too_long: `Розбийте довгу репліку в тексті сцени на дві частини: так Gemini простіше вкластися в ${wordsUk(MAX_WORDS_IN_LONGEST_SHOT)} на кадр.`,
  duration_range: `Розбийте довгий опис дії на кілька абзаців: так Gemini простіше розкласти його на кадри до ${SHOT_DURATION_MAX_SECONDS} с.`,
  unknown_script_speaker:
    'Натисніть «Змінити текст сцени»: там можна виправити текст і додати персонажа в довідник поруч. Епізодичну роль без власного вигляду перекажіть дією, без «ІМ’Я:» на початку рядка: наприклад, «The waiter asks if they need anything else».',
  dialogue_mismatch:
    'Gemini змінив слова репліки, а в кадри вони мають іти дослівно. Ремарку в дужках винесіть з репліки в окремий рядок дії. Розмовні форми на кшталт «gonna» Gemini іноді «виправляє»: якщо вони не важливі, запишіть повну форму.',
}

/** Problems in the scene itself: no LLM answer can fix them, only the producer. */
export function isSceneIssue(issue: Issue): boolean {
  return issue.code === 'unknown_script_speaker'
}

/** Advice for the failure screen: one line per kind of problem, in order of first appearance. */
export function failureAdvice(issues: readonly Issue[]): string[] {
  return [...new Set(issues.map((issue) => ADVICE[issue.code]))]
}
