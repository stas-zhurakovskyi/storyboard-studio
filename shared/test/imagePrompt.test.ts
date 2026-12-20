import { describe, expect, it } from 'vitest'
import type { Shot } from '../src/domain.ts'
import { buildImagePrompt } from '../src/imagePrompt.ts'
import { SAMPLE_CHARACTERS } from './fixtures.ts'

type PromptShot = Pick<Shot, 'shotSize' | 'setting' | 'action' | 'characters' | 'visualNotes'>

const waiting: PromptShot = {
  shotSize: 'wide',
  characters: ['maya'],
  action: 'Maya waits alone at a corner table, city lights behind her.',
  setting: 'rooftop restaurant, evening, city lights',
  visualNotes: '',
}
const arrival: PromptShot = {
  shotSize: 'medium',
  characters: ['claire', 'maya'],
  action: 'Claire arrives out of breath and sits down without asking.',
  setting: 'rooftop restaurant, evening, city lights',
  visualNotes: '',
}
const railing: PromptShot = {
  shotSize: 'wide',
  characters: ['maya', 'claire'],
  action: 'Later. The restaurant is empty. Maya stands at the railing; Claire joins her.',
  setting: 'rooftop restaurant, later, empty, dark outside',
  visualNotes: "Maya wears Claire's grey jacket over her red dress.",
}

describe('buildImagePrompt', () => {
  it('describes framing, setting, action and everyone in frame', () => {
    const prompt = buildImagePrompt(arrival, SAMPLE_CHARACTERS)
    expect(prompt).toContain('Medium shot, vertical 9:16')
    expect(prompt).toContain('Setting: rooftop restaurant, evening, city lights.')
    expect(prompt).toContain('Claire arrives out of breath')
    expect(prompt).toContain(
      'Claire: 30, short ash-blonde bob, grey eyes; wearing grey suit, white shirt.',
    )
    expect(prompt).toContain('Maya: 28, long dark wavy hair')
  })

  it('adds scene-specific look changes after the character sheet', () => {
    const prompt = buildImagePrompt(railing, SAMPLE_CHARACTERS)
    expect(prompt.trim().split('\n').at(-1)).toBe(
      "Note: Maya wears Claire's grey jacket over her red dress.",
    )
  })

  it('changes when the action is edited', () => {
    const shot = waiting
    expect(buildImagePrompt({ ...shot, action: 'Maya laughs.' }, SAMPLE_CHARACTERS)).not.toBe(
      buildImagePrompt(shot, SAMPLE_CHARACTERS),
    )
  })
})
