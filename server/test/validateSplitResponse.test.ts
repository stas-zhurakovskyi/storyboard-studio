import { describe, expect, it } from 'vitest'
import {
  type Issue,
  type IssueCode,
  SAMPLE_SCENE_TEXT,
  SHOT_VISUAL_NOTES_MAX_LENGTH,
} from '@storyboard/shared'
import { SAMPLE_CHARACTERS } from '@storyboard/shared/testing'
import type { LlmShot } from '../src/llm/llmResponse.ts'
import { validateSplitResponse } from '../src/llm/validateSplitResponse.ts'
import { sampleShots } from './support/sampleShots.ts'

function validate(shots: unknown, sceneText = SAMPLE_SCENE_TEXT) {
  return validateSplitResponse(JSON.stringify({ shots }), SAMPLE_CHARACTERS, sceneText)
}

function issuesOf(result: ReturnType<typeof validate>): Issue[] {
  if (result.ok) throw new Error('expected validation to fail')
  return result.issues
}

function codes(result: ReturnType<typeof validate>): IssueCode[] {
  return issuesOf(result).map((issue) => issue.code)
}

/** A scene without NAME: dialogue, so the dialogue check stays out of rule-specific tests. */
const PROSE_SCENE = 'Maya waits at a table. Claire arrives and they talk quietly.'

function withShot(changes: Partial<LlmShot>, index = 0): LlmShot[] {
  const shots = sampleShots()
  shots[index] = { ...shots[index]!, ...changes }
  return shots
}

describe('validateSplitResponse', () => {
  it('accepts the valid split of the sample scene', () => {
    const result = validate(sampleShots())
    expect(result).toEqual({ ok: true, shots: sampleShots() })
  })

  it('reports non-JSON text as invalid_json', () => {
    const result = validateSplitResponse(
      'Sure! Here are the shots:',
      SAMPLE_CHARACTERS,
      SAMPLE_SCENE_TEXT,
    )
    expect(codes(result)).toEqual(['invalid_json'])
  })

  it('tolerates a ```json code fence around valid JSON', () => {
    const fenced = '```json\n' + JSON.stringify({ shots: sampleShots() }) + '\n```'
    expect(validateSplitResponse(fenced, SAMPLE_CHARACTERS, SAMPLE_SCENE_TEXT).ok).toBe(true)
  })

  it('reports a missing field with the shot number and field path', () => {
    const shots: Record<string, unknown>[] = sampleShots()
    delete shots[2]!.action
    const [issue] = issuesOf(validate(shots))
    expect(issue).toMatchObject({ shotNumber: 3, field: 'action', code: 'invalid_shape' })
  })

  it('reports a wrong type deep inside a shot', () => {
    const shots = sampleShots() as unknown as Record<string, unknown>[]
    shots[3]!.line = { speaker: 'claire', text: 42 }
    expect(issuesOf(validate(shots))[0]).toMatchObject({
      shotNumber: 4,
      field: 'line.text',
      code: 'invalid_shape',
    })
  })

  it('reports an unknown shot size as invalid_shape', () => {
    expect(codes(validate(withShot({ shotSize: 'dutch_angle' as LlmShot['shotSize'] })))).toEqual([
      'invalid_shape',
    ])
  })

  it('requires a setting and keeps setting and visual notes within their limits', () => {
    const tooLong = 'x'.repeat(SHOT_VISUAL_NOTES_MAX_LENGTH + 1)
    const result = validate(withShot({ setting: '  ', visualNotes: tooLong }), PROSE_SCENE)
    expect(issuesOf(result)).toEqual([
      expect.objectContaining({ shotNumber: 1, field: 'setting', code: 'invalid_shape' }),
      expect.objectContaining({ shotNumber: 1, field: 'visualNotes', code: 'invalid_shape' }),
    ])
  })

  it('reports a missing shots list', () => {
    const result = validateSplitResponse('{"frames": []}', SAMPLE_CHARACTERS, SAMPLE_SCENE_TEXT)
    expect(issuesOf(result)[0]).toMatchObject({
      shotNumber: null,
      field: 'shots',
      code: 'invalid_shape',
    })
  })

  it('reports an empty shots list', () => {
    expect(codes(validate([]))).toEqual(['empty'])
  })

  it.each([1, 7, 3.5, 0, -2])('rejects duration %s', (duration) => {
    const shots = withShot({ duration, line: null })
    expect(issuesOf(validate(shots, PROSE_SCENE))).toEqual([
      { shotNumber: 1, field: 'duration', code: 'duration_range', details: { duration } },
    ])
  })

  it('rejects a character that is not in the list', () => {
    const shots = withShot({ characters: ['maya', 'waiter'] }, 8)
    expect(issuesOf(validate(shots))).toEqual([
      {
        shotNumber: 9,
        field: 'characters',
        code: 'unknown_character',
        details: { characterId: 'waiter' },
      },
    ])
  })

  it('rejects an unknown speaker', () => {
    const shots = withShot({ line: { speaker: 'waiter', text: 'Your wine.' } }, 8)
    expect(codes(validate(shots, PROSE_SCENE))).toEqual(['unknown_speaker'])
  })

  it('allows a known speaker who is off-screen', () => {
    const shots = sampleShots()
    expect(shots[5]!.characters).not.toContain(shots[5]!.line!.speaker)
    expect(validate(shots).ok).toBe(true)
  })

  it('accepts exactly duration × 2.5 words and rejects one more', () => {
    const fifteen =
      'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen'
    const fits = withShot({ duration: 6, line: { speaker: 'maya', text: fifteen } })
    expect(validate(fits, PROSE_SCENE).ok).toBe(true)

    const tooLong = withShot({ duration: 6, line: { speaker: 'maya', text: `${fifteen} sixteen` } })
    expect(issuesOf(validate(tooLong, PROSE_SCENE))).toEqual([
      {
        shotNumber: 1,
        field: 'line.text',
        code: 'line_too_long',
        details: { speaker: 'maya', wordCount: 16, maxWordCount: 15, duration: 6 },
      },
    ])
  })

  it('reports the first gap in numbering', () => {
    const shots = sampleShots()
    shots[4]!.number = 6
    shots[5]!.number = 7
    expect(issuesOf(validate(shots))).toEqual([
      { shotNumber: 5, field: 'number', code: 'numbering', details: { expected: 5, received: 6 } },
    ])
  })

  it('collects several problems in one pass', () => {
    const shots = sampleShots()
    shots[0]!.duration = 9
    shots[8]!.characters = ['maya', 'claire', 'waiter']
    shots[3]!.duration = 2 // 10 words in a 2-second shot
    expect(codes(validate(shots))).toEqual(['duration_range', 'line_too_long', 'unknown_character'])
  })

  describe('dialogue fidelity', () => {
    it('catches a paraphrased line', () => {
      const shots = withShot({ line: { speaker: 'maya', text: 'So tell me now.' } }, 7)
      expect(issuesOf(validate(shots))).toEqual([
        {
          shotNumber: 8,
          field: 'line.text',
          code: 'dialogue_mismatch',
          details: {
            speaker: 'maya',
            expectedText: 'then tell me now',
            receivedText: 'so tell me now',
          },
        },
      ])
    })

    it('catches a dropped part of a long line', () => {
      const shots = withShot({ line: null }, 4)
      const [issue] = issuesOf(validate(shots))
      expect(issue).toMatchObject({
        code: 'dialogue_mismatch',
        shotNumber: 6,
        details: { speaker: 'claire' },
      })
      expect(String(issue!.details.expectedText)).toMatch(/^before anyone from the family/)
    })

    it('catches a line given to the wrong character', () => {
      const shots = withShot({ line: { speaker: 'claire', text: 'Then tell me. Now.' } }, 7)
      expect(codes(validate(shots))).toEqual(['dialogue_mismatch', 'dialogue_mismatch'])
    })

    it('catches an invented line', () => {
      const shots = withShot({ line: { speaker: 'maya', text: 'Hi.' } }, 0)
      expect(codes(validate(shots))).toEqual(['dialogue_mismatch'])
    })

    it('ignores punctuation and case differences', () => {
      const shots = withShot({ line: { speaker: 'maya', text: 'then tell me now' } }, 7)
      expect(validate(shots).ok).toBe(true)
    })

    it('is skipped when the scene has no NAME: dialogue', () => {
      const shots = withShot({ line: { speaker: 'maya', text: 'Anything at all.' } }, 0)
      expect(validate(shots, PROSE_SCENE).ok).toBe(true)
    })
  })
})
