import { describe, expect, it } from 'vitest'
import { SAMPLE_SCENE_TEXT } from '@storyboard/shared'
import { SAMPLE_CHARACTERS } from '@storyboard/shared/testing'
import {
  checkScriptSpeakers,
  extractScriptDialogue,
  normalizeForComparison,
} from '../src/llm/dialogue.ts'

describe('extractScriptDialogue', () => {
  it('finds every speech of the sample scene', () => {
    expect(extractScriptDialogue(SAMPLE_SCENE_TEXT).map((speech) => speech.speakerName)).toEqual([
      'CLAIRE',
      'MAYA',
      'CLAIRE',
    ])
  })

  it('joins a speech wrapped over several lines until a blank line', () => {
    const scene = "CLAIRE: You weren't supposed\nto find out like this.\n\nShe sits."
    expect(extractScriptDialogue(scene)).toEqual([
      { speakerName: 'CLAIRE', text: "You weren't supposed to find out like this." },
    ])
  })

  it('ends a speech at an action line that follows a finished sentence', () => {
    const scene = 'MAYA: Then tell me. Now.\nA WAITER sets down two glasses.'
    expect(extractScriptDialogue(scene)).toEqual([
      { speakerName: 'MAYA', text: 'Then tell me. Now.' },
    ])
  })

  it('drops parentheticals inside a speech', () => {
    const scene = "CLAIRE: (quietly) I'm not leaving (beat) you."
    expect(extractScriptDialogue(scene)).toEqual([
      { speakerName: 'CLAIRE', text: "I'm not leaving you." },
    ])
  })

  it('accepts extensions like (V.O.) and ignores headings and action', () => {
    const scene = 'INT. ROOFTOP — EVENING\n\nLATER. It is dark.\n\nMAYA (V.O.): Not now.'
    expect(extractScriptDialogue(scene)).toEqual([{ speakerName: 'MAYA', text: 'Not now.' }])
  })

  it('returns nothing for prose without NAME: lines', () => {
    expect(extractScriptDialogue('Maya waits. Claire arrives and says she is sorry.')).toEqual([])
  })
})

describe('normalizeForComparison', () => {
  it('ignores case, punctuation and curly apostrophes', () => {
    expect(normalizeForComparison('Then tell me. NOW!')).toEqual(['then', 'tell', 'me', 'now'])
    expect(normalizeForComparison('You weren’t — "supposed"')).toEqual([
      'you',
      "weren't",
      'supposed',
    ])
  })
})

describe('checkScriptSpeakers', () => {
  const speakers = (sceneText: string) =>
    checkScriptSpeakers(sceneText, SAMPLE_CHARACTERS).map((issue) => issue.details)

  it('accepts the sample scene: everyone who speaks is in the character list', () => {
    expect(speakers(SAMPLE_SCENE_TEXT)).toEqual([])
  })

  it('reports each unknown speaker once', () => {
    expect(speakers('WAITER: Anything else?\n\nMAYA: No.\n\nWAITER: As you wish.')).toEqual([
      { speakerName: 'WAITER', similarName: '' },
    ])
  })

  it('suggests the known character for a misspelt or longer name', () => {
    expect(speakers('CLAIR: Hi.\n\nMAYA STONE (V.O.): Hello.')).toEqual([
      { speakerName: 'CLAIR', similarName: 'Claire' },
      { speakerName: 'MAYA STONE', similarName: 'Maya' },
    ])
  })

  it('does not take screenplay directions for speakers', () => {
    expect(speakers('CUT TO: EXT. PARK — DAY\n\nSUPER: Two years later')).toEqual([])
  })
})
