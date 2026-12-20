import { describe, expect, it } from 'vitest'
import { SAMPLE_SCENE_TEXT } from '@storyboard/shared'
import {
  createMockLlmClient,
  makeTypicalMistakes,
  splitSceneByRules,
} from './support/mockLlmClient.ts'
import { splitScene } from '../src/llm/splitScene.ts'
import { SAMPLE_CHARACTERS } from '@storyboard/shared/testing'
import { validateSplitResponse } from '../src/llm/validateSplitResponse.ts'

const instant = async () => {}

describe('splitSceneByRules', () => {
  it('produces a valid split of the sample scene', () => {
    const shots = splitSceneByRules(SAMPLE_SCENE_TEXT, SAMPLE_CHARACTERS)
    const result = validateSplitResponse(
      JSON.stringify({ shots }),
      SAMPLE_CHARACTERS,
      SAMPLE_SCENE_TEXT,
    )
    expect(result.ok).toBe(true)
    expect(shots.filter((shot) => shot.line?.speaker === 'claire').length).toBeGreaterThanOrEqual(4)
  })

  it('keeps the speech of an unknown speaker in the action; only the scene problem is left', () => {
    const scene = `EXT. PARK — DAY

Maya runs along the path.

WAITER: Excuse me, miss!

MAYA: Not now, I am late, I am terribly late, and nobody is going to wait for me today, not even you.`
    const shots = splitSceneByRules(scene, SAMPLE_CHARACTERS)
    const result = validateSplitResponse(JSON.stringify({ shots }), SAMPLE_CHARACTERS, scene)
    expect(result.ok ? [] : result.issues.map((issue) => issue.code)).toEqual([
      'unknown_script_speaker',
    ])
    expect(shots[0]!.setting).toBe('park, day')
  })
})

describe('mock LLM client', () => {
  it('in the repair scenario fails once, then gets fixed by the loop', async () => {
    const llmClient = createMockLlmClient({
      characters: () => SAMPLE_CHARACTERS,
      scenario: 'repair',
      sleep: instant,
    })
    const outcome = await splitScene({
      sceneText: SAMPLE_SCENE_TEXT,
      characters: SAMPLE_CHARACTERS,
      llmClient,
    })
    expect(outcome.ok).toBe(true)
    expect(outcome.attempts).toHaveLength(2)
    expect(outcome.attempts[0]!.issues.map((issue) => issue.code).sort()).toEqual([
      'line_too_long',
      'unknown_character',
    ])
  })

  it('cannot fix a speaker missing from the character list: three attempts, one scene problem', async () => {
    const scene = `INT. ROOFTOP RESTAURANT — EVENING

A waiter approaches the table.

WAITER: Can I bring you anything else, ladies?

MAYA: Just the check, please.`
    const llmClient = createMockLlmClient({
      characters: () => SAMPLE_CHARACTERS,
      scenario: 'valid',
      sleep: instant,
    })
    const outcome = await splitScene({ sceneText: scene, characters: SAMPLE_CHARACTERS, llmClient })
    expect(outcome.ok).toBe(false)
    expect(outcome.attempts).toHaveLength(3)
    if (!outcome.ok) {
      expect(outcome.failure.issues).toEqual([
        expect.objectContaining({
          code: 'unknown_script_speaker',
          details: { speakerName: 'WAITER', similarName: '' },
        }),
      ])
    }
  })

  it('in the always_invalid scenario ends on the failure screen', async () => {
    const llmClient = createMockLlmClient({
      characters: () => SAMPLE_CHARACTERS,
      scenario: 'always_invalid',
      sleep: instant,
    })
    const outcome = await splitScene({
      sceneText: SAMPLE_SCENE_TEXT,
      characters: SAMPLE_CHARACTERS,
      llmClient,
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.attempts).toHaveLength(3)
  })
})

describe('makeTypicalMistakes', () => {
  const heading = 'INT. ROOM — NIGHT\n\nMaya and Claire sit at the table.\n\n'
  it.each([
    ['an extra in capitals', 'A NURSE walks in and checks the drip.', ['unknown_character']],
    [
      'a speech longer than the longest shot',
      'MAYA: He used to say that family is the only thing you cannot buy, cannot sell and cannot replace, and I believed him.',
      ['line_too_long'],
    ],
    ['spoken forms', "CLAIRE: I'm gonna tell them tomorrow.", ['dialogue_mismatch']],
    [
      'a stage direction in a speech',
      "CLAIRE: (quietly) I didn't sleep at all.",
      ['dialogue_mismatch'],
    ],
    [
      'a long action paragraph',
      'Claire walks along the long corridor past the closed doors, the empty chairs, the old portraits and the broken lamps, while the rain hammers on the windows and somewhere far away a phone keeps ringing and ringing until it suddenly stops.',
      ['duration_range'],
    ],
    ['no trap at all', 'MAYA: Hi.', ['duration_range']],
  ])('turns %s into exactly its mistake', (_trap, paragraph, expectedCodes) => {
    const scene = heading + paragraph
    const shots = makeTypicalMistakes(
      splitSceneByRules(scene, SAMPLE_CHARACTERS),
      scene,
      SAMPLE_CHARACTERS,
    )
    const result = validateSplitResponse(JSON.stringify({ shots }), SAMPLE_CHARACTERS, scene)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect([...new Set(result.issues.map((issue) => issue.code))]).toEqual(expectedCodes)
    }
  })
})
