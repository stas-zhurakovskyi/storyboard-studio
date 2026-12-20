import { describe, expect, it } from 'vitest'
import {
  countWords,
  isAllowedDuration,
  maxWordCountForDuration,
  minDurationForWordCount,
} from '../src/limits.ts'

describe('countWords', () => {
  it.each([
    ['', 0],
    ['   ', 0],
    ["You weren't supposed to find out like this.", 8],
    ['Then tell me. Now.', 4],
    ['before the board-meeting — and after', 5],
    ['...  —  !', 0],
    ['line\nbreaks\tand  spaces', 4],
    ['Привіт, світе', 2],
  ])('%j → %i', (text, expected) => {
    expect(countWords(text)).toBe(expected)
  })
})

describe('word limits by duration', () => {
  it('follows words ≤ duration × 2.5, rounded down', () => {
    expect([2, 3, 4, 5, 6].map(maxWordCountForDuration)).toEqual([5, 7, 10, 12, 15])
  })

  it('finds the shortest duration that fits a line', () => {
    expect(minDurationForWordCount(1)).toBe(2)
    expect(minDurationForWordCount(8)).toBe(4)
    expect(minDurationForWordCount(15)).toBe(6)
    expect(minDurationForWordCount(16)).toBeNull()
  })

  it('allows only whole seconds from 2 to 6', () => {
    expect([1, 2, 3.5, 6, 7].map(isAllowedDuration)).toEqual([false, true, false, true, false])
  })
})
