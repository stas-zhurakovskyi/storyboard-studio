import { describe, expect, it } from 'vitest'
import { characterDeleteBlocker, scenesWithCharacter } from '../src/characterUsage.ts'
import type { Character } from '../src/characters.ts'
import type { Scene, Shot } from '../src/domain.ts'

const daniel: Character = { id: 'daniel', name: 'Daniel', look: '35', outfit: 'navy coat' }

function scene(id: string, heading: string, status: Scene['status'] = 'ready'): Scene {
  return { id, heading, status } as Scene
}

function shot(sceneId: string, characters: string[], speaker?: string): Shot {
  return {
    sceneId,
    characters,
    line: speaker ? { speaker, text: 'Hi.' } : null,
  } as Shot
}

describe('characterDeleteBlocker', () => {
  it('lets a character nobody uses go', () => {
    const scenes = [scene('a', 'INT. ROOFTOP — EVENING'), scene('b', 'RESTAURANT — DAY', 'failed')]
    expect(characterDeleteBlocker(daniel, scenes, [shot('a', ['maya'])])).toBeUndefined()
  })

  it('finds the scene whose shots show the character or give it a line', () => {
    const scenes = [scene('a', 'INT. ROOFTOP — EVENING'), scene('b', 'RESTAURANT — DAY')]
    expect(scenesWithCharacter('daniel', scenes, [shot('b', ['maya'], 'daniel')])).toEqual([
      scenes[1],
    ])
    expect(characterDeleteBlocker(daniel, scenes, [shot('a', ['daniel'])])).toBe(
      'Daniel є в одній сцені. Щоб видалити, спершу закрийте її вкладку.',
    )
  })

  it('counts the scenes without naming them, so the tooltip stays short', () => {
    const scenes = [
      scene('a', 'ROOFTOP'),
      scene('b', 'ROOFTOP'),
      scene('c', 'BAR'),
      scene('d', 'PARK'),
    ]
    const shots = scenes.map((each) => shot(each.id, ['daniel']))
    expect(characterDeleteBlocker(daniel, scenes, shots)).toBe(
      'Daniel є в 4 сценах. Щоб видалити, спершу закрийте їхні вкладки.',
    )
  })

  it('waits for a running split, which works with the current cast', () => {
    expect(characterDeleteBlocker(daniel, [scene('a', 'ROOFTOP', 'splitting')], [])).toBe(
      'Зачекайте, поки Gemini розіб’є сцену.',
    )
  })
})
