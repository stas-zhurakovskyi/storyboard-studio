import { describe, expect, it } from 'vitest'
import { formatResponse } from '@/lib/formatResponse.ts'

describe('formatResponse', () => {
  it('indents JSON that came on one line', () => {
    expect(formatResponse('{"shots":[{"number":1}]}')).toBe(
      '{\n  "shots": [\n    {\n      "number": 1\n    }\n  ]\n}',
    )
  })

  it('shows an answer that is not JSON as it came', () => {
    expect(formatResponse('Sure! Here are the shots: {"shots": [')).toBe(
      'Sure! Here are the shots: {"shots": [',
    )
  })
})
