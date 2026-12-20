import { describe, expect, it } from 'vitest'
import { ISSUE_CODES } from '@storyboard/shared'
import { ISSUE_EXAMPLES, SAMPLE_CHARACTERS } from '@storyboard/shared/testing'
import { issueToLlmText } from '../src/llm/issueToLlmText.ts'

describe('issueToLlmText', () => {
  it.each(ISSUE_CODES)('%s has an English text for the LLM', (code) => {
    const text = issueToLlmText(ISSUE_EXAMPLES[code], SAMPLE_CHARACTERS)
    expect(text.length).toBeGreaterThan(10)
    expect(text).not.toMatch(/undefined|null|\[object/)
  })

  it('tells the LLM how to fix a long line', () => {
    const text = issueToLlmText(ISSUE_EXAMPLES.line_too_long, SAMPLE_CHARACTERS)
    expect(text).toContain('Shot 4')
    expect(text).toContain('split the line across consecutive shots')
  })

  it('mentions the allowed character ids for unknown characters', () => {
    expect(issueToLlmText(ISSUE_EXAMPLES.unknown_character, SAMPLE_CHARACTERS)).toContain(
      '"maya", "claire"',
    )
  })
})
