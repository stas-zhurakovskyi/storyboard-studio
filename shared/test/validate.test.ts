import { describe, expect, it } from 'vitest'
import { validateShotContent } from '../src/validate.ts'
import { SAMPLE_CHARACTERS } from './fixtures.ts'

describe('validateShotContent (manual edits)', () => {
  it('uses the same rules as the LLM check', () => {
    const issues = validateShotContent(
      {
        duration: 2,
        characters: ['maya'],
        line: { speaker: 'maya', text: 'one two three four five six' },
      },
      SAMPLE_CHARACTERS,
      4,
    )
    expect(issues).toEqual([
      {
        shotNumber: 4,
        field: 'line.text',
        code: 'line_too_long',
        details: { speaker: 'maya', wordCount: 6, maxWordCount: 5, duration: 2 },
      },
    ])
  })
})
