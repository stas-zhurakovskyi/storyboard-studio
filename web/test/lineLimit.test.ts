import { describe, expect, it } from 'vitest'
import { lineTooLongHint } from '@/lib/lineLimit.ts'

describe('lineTooLongHint', () => {
  it('is null when the line fits', () => {
    expect(lineTooLongHint(10, 4)).toBeNull()
  })

  it('suggests a shorter line or the duration that fits', () => {
    expect(lineTooLongHint(12, 4)).toBe(
      'Скоротіть репліку до 10 слів або збільште тривалість до 5 с.',
    )
  })

  it('suggests splitting when even 6 seconds is not enough', () => {
    expect(lineTooLongHint(18, 6)).toMatch(/до 15 слів.*розбити на кілька кадрів/)
  })
})
