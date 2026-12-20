import { describe, expect, it } from 'vitest'
import { ISSUE_CODES } from '../src/domain.ts'
import { issueToUserText, pluralUk } from '../src/messages.ts'
import { ISSUE_EXAMPLES, SAMPLE_CHARACTERS } from './fixtures.ts'

describe('issueToUserText', () => {
  it.each(ISSUE_CODES)('%s has a Ukrainian text for the producer', (code) => {
    const text = issueToUserText(ISSUE_EXAMPLES[code], SAMPLE_CHARACTERS)
    expect(text.length).toBeGreaterThan(10)
    expect(text).not.toMatch(/undefined|null|\[object/)
    expect(text).toMatch(/[а-яіїєґ]/i)
  })

  it('tells the producer exactly what is wrong with a long line', () => {
    expect(issueToUserText(ISSUE_EXAMPLES.line_too_long, SAMPLE_CHARACTERS)).toBe(
      'Кадр 4: репліка Claire — 19 слів, а в 6 с вміщується 15.',
    )
  })

  it('leaves out the shot prefix for lists already grouped by shot', () => {
    expect(
      issueToUserText(ISSUE_EXAMPLES.line_too_long, SAMPLE_CHARACTERS, { withShotPrefix: false }),
    ).toBe('Репліка Claire — 19 слів, а в 6 с вміщується 15.')
  })

  it('names the speaker and the fix for a likely typo', () => {
    expect(issueToUserText(ISSUE_EXAMPLES.unknown_script_speaker, SAMPLE_CHARACTERS)).toBe(
      'У сценарії говорить «CLAIR», а такого персонажа немає в довіднику. Схоже на одруківку: виправте ім’я на «CLAIRE».',
    )
  })
})

describe('pluralUk', () => {
  it.each([
    [1, 'слово'],
    [2, 'слова'],
    [4, 'слова'],
    [5, 'слів'],
    [11, 'слів'],
    [14, 'слів'],
    [21, 'слово'],
    [22, 'слова'],
    [25, 'слів'],
  ])('%i → %s', (count, form) => {
    expect(pluralUk(count, ['слово', 'слова', 'слів'])).toBe(form)
  })
})
