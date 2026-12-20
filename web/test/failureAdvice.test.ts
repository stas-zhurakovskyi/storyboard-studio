import { describe, expect, it } from 'vitest'
import { ISSUE_EXAMPLES } from '@storyboard/shared/testing'
import { failureAdvice, isSceneIssue } from '@/lib/failureAdvice.ts'

describe('scene problems', () => {
  it('are told apart from mistakes of the answer', () => {
    expect(isSceneIssue(ISSUE_EXAMPLES.unknown_script_speaker)).toBe(true)
    expect(isSceneIssue(ISSUE_EXAMPLES.unknown_speaker)).toBe(false)
  })
})

describe('failureAdvice', () => {
  it('gives one piece of advice per kind of problem, in order of appearance', () => {
    const advice = failureAdvice([
      ISSUE_EXAMPLES.line_too_long,
      ISSUE_EXAMPLES.unknown_character,
      ISSUE_EXAMPLES.line_too_long,
      ISSUE_EXAMPLES.invalid_json,
      ISSUE_EXAMPLES.numbering,
    ])
    expect(advice).toHaveLength(3)
    expect(advice[0]).toContain('Розбийте довгу репліку')
    expect(advice[1]).toContain('довідник персонажів')
    expect(advice[2]).toContain('Текст можна не міняти')
  })
})
