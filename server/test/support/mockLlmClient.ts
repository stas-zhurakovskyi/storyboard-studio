import {
  type Character,
  SHOT_DURATION_MAX_SECONDS,
  SHOT_DURATION_MIN_SECONDS,
  SHOT_ACTION_MAX_LENGTH,
  characterName,
  countWords,
  maxWordCountForDuration,
  minDurationForWordCount,
} from '@storyboard/shared'
import type { LlmClient } from '../../src/llm/llmClient.ts'
import { extractSceneText } from '../../src/llm/prompts.ts'
import { sleep as realSleep } from '../../src/sleep.ts'
import { type LlmShot } from '../../src/llm/llmResponse.ts'
import { SPEECH_START, extractScriptDialogue, speakerIdForName } from '../../src/llm/dialogue.ts'

/**
 * - repair: the first answer has typical mistakes, the repair answer is valid (the loop);
 * - valid: always valid;
 * - always_invalid: every answer has the same mistakes (the failure screen).
 * Which mistakes depends on the traps in the script: see makeTypicalMistakes.
 */
export type MockScenario = 'repair' | 'valid' | 'always_invalid'

export interface MockLlmClientOptions {
  /** Read on every call: the producer may add or rename characters while the server runs. */
  characters: () => readonly Character[]
  scenario?: MockScenario
  latencyMilliseconds?: number
  sleep?: (milliseconds: number) => Promise<void>
}

/** Test stand-in for Gemini: a rule-based split of any "NAME: text" scene. */
export function createMockLlmClient({
  characters,
  scenario = 'repair',
  latencyMilliseconds = 1200,
  sleep = realSleep,
}: MockLlmClientOptions): LlmClient {
  return {
    async complete(request) {
      await sleep(latencyMilliseconds)
      const firstTurn = request.turns[0]?.text ?? ''
      const sceneText = extractSceneText(firstTurn) ?? firstTurn
      const attemptNumber = request.turns.filter((turn) => turn.role === 'user').length
      const knownCharacters = characters()
      const shots = splitSceneByRules(sceneText, knownCharacters)
      const broken = scenario === 'always_invalid' || (scenario === 'repair' && attemptNumber === 1)
      return JSON.stringify(
        { shots: broken ? makeTypicalMistakes(shots, sceneText, knownCharacters) : shots },
        null,
        2,
      )
    },
  }
}

const HEADING = /^(INT|EXT|INT\/EXT|I\/E)[.\s]/

/**
 * Paragraph per action shot; speeches cut into ≤ 15-word chunks at punctuation. Speeches are
 * read by the validator's own parser, so the lines always match the script. Always valid.
 */
export function splitSceneByRules(sceneText: string, characters: readonly Character[]): LlmShot[] {
  const paragraphs = sceneText
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)

  let setting = 'interior'
  const shots: Omit<LlmShot, 'number'>[] = []
  const mentioned = (text: string) =>
    characters
      .filter((character) => new RegExp(`\\b${character.name}\\b`, 'i').test(text))
      .map((character) => character.id)

  for (const rawParagraph of paragraphs) {
    const paragraph = rawParagraph.replace(/\s+/g, ' ')
    if (HEADING.test(paragraph)) {
      setting = paragraph
        .replace(HEADING, '')
        .replace(/\s+[—–-]\s+/, ', ')
        .trim()
        .toLowerCase()
      continue
    }
    if (/^LATER\b/.test(paragraph)) setting = `${setting.split(',')[0]}, later`

    const startsWithSpeech = SPEECH_START.test(rawParagraph.split(/\r?\n/)[0]!)
    const [speech] = startsWithSpeech ? extractScriptDialogue(rawParagraph) : []
    const speaker = speech ? speakerIdForName(characters, speech.speakerName) : null
    if (speech && speaker) {
      const name = characterName(characters, speaker)
      chunkSpeech(speech.text).forEach((chunk, index) => {
        shots.push({
          duration:
            minDurationForWordCount(countWords(chunk.join(' '))) ?? SHOT_DURATION_MAX_SECONDS,
          shotSize: index % 2 === 0 ? 'close' : 'medium',
          characters: [speaker],
          action: index === 0 ? `${name} speaks.` : `${name} goes on.`,
          line: { speaker, text: chunk.join(' ') },
          setting,
          visualNotes: '',
        })
      })
      continue
    }

    const words = countWords(paragraph)
    shots.push({
      duration: Math.min(
        SHOT_DURATION_MAX_SECONDS,
        Math.max(SHOT_DURATION_MIN_SECONDS, 2 + Math.floor(words / 6)),
      ),
      shotSize: shots.length === 0 ? 'wide' : 'medium',
      characters: mentioned(paragraph),
      action: paragraph.slice(0, SHOT_ACTION_MAX_LENGTH),
      line: null,
      setting,
      visualNotes: '',
    })
  }

  if (shots.length === 0) {
    shots.push({
      duration: 3,
      shotSize: 'wide',
      characters: [],
      action: 'Establishing shot.',
      line: null,
      setting,
      visualNotes: '',
    })
  }
  return shots.map((shot, index) => ({ number: index + 1, ...shot }))
}

const MAX_WORDS_PER_SHOT = maxWordCountForDuration(SHOT_DURATION_MAX_SECONDS)

/** Cuts a speech into chunks of at most MAX_WORDS_PER_SHOT words (a lone "—" is not a word). */
function chunkSpeech(text: string): string[][] {
  const tokens = text.trim().split(/\s+/)
  const chunks: string[][] = []
  let current: string[] = []
  for (const token of tokens) {
    current.push(token)
    if (countWords(current.join(' ')) === MAX_WORDS_PER_SHOT) {
      // Prefer to cut after the last comma/full stop in the chunk, like a natural pause.
      const pause = current.findLastIndex((token, index) => index >= 4 && /[.,;!?]$/.test(token))
      const cut = pause === -1 ? current.length : pause + 1
      chunks.push(current.slice(0, cut))
      current = current.slice(cut)
    }
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

/** Spoken forms a model tends to "correct", which breaks the word-for-word rule. */
const COLLOQUIAL_FORMS: readonly [RegExp, string][] = [
  [/\bgonna\b/gi, 'going to'],
  [/\bwanna\b/gi, 'want to'],
  [/\bgotta\b/gi, 'have got to'],
  [/\bkinda\b/gi, 'kind of'],
  [/\bain't\b/gi, 'is not'],
]
/** Upper-case words in an action that do not introduce a person. */
const NOT_A_PERSON = new Set(['LATER', 'CONTINUOUS', 'INT', 'EXT', 'DAY', 'NIGHT'])
/** An action paragraph this long gets more than the maximum duration. */
const LONG_ACTION_WORD_COUNT = 40

/**
 * Mistakes Gemini really makes, each provoked by a trap in the script:
 * - a person introduced in capitals ("A WAITER") but missing from the character list lands in
 *   "characters";
 * - a speech longer than the longest shot fits is not split;
 * - spoken forms ("gonna") are rewritten into full ones;
 * - a stage direction in brackets ("(whispers)") stays in the line;
 * - a long action paragraph gets more seconds than allowed.
 * A script with no trap gets a too long first shot, so the repair loop always has work.
 */
export function makeTypicalMistakes(
  shots: readonly LlmShot[],
  sceneText: string,
  characters: readonly Character[],
): LlmShot[] {
  const knownNames = new Set(characters.map((character) => character.name.toUpperCase()))
  let broken = structuredClone(shots) as LlmShot[]
  let changed = false

  for (const shot of broken) {
    if (!shot.line && !SPEECH_START.test(shot.action)) {
      const extras = (shot.action.match(/\b[A-Z][A-Z'-]{2,}\b/g) ?? []).filter(
        (word) => !knownNames.has(word) && !NOT_A_PERSON.has(word),
      )
      for (const extra of new Set(extras)) {
        shot.characters = [...shot.characters, personId(extra)]
        changed = true
      }
      if (countWords(shot.action) >= LONG_ACTION_WORD_COUNT) {
        shot.duration = SHOT_DURATION_MIN_SECONDS + Math.floor(countWords(shot.action) / 6)
        changed = true
      }
    }
    if (shot.line) {
      const original = shot.line.text
      for (const [form, fullForm] of COLLOQUIAL_FORMS) {
        shot.line.text = shot.line.text.replace(form, fullForm)
      }
      if (shot.line.text !== original) {
        fitDuration(shot)
        changed = true
      }
    }
  }

  for (const { speakerName, direction, text } of speechesWithDirections(sceneText)) {
    const speaker = speakerIdForName(characters, speakerName)
    const shot = broken.find((candidate) => candidate.line && text.startsWith(candidate.line.text))
    if (speaker && shot?.line?.speaker === speaker) {
      shot.line.text = `(${direction}) ${shot.line.text}`
      fitDuration(shot)
      changed = true
    }
  }

  const merged: LlmShot[] = []
  for (const shot of broken) {
    const previous = merged.at(-1)
    if (shot.action.endsWith(' goes on.') && previous?.line && shot.line) {
      previous.line.text = `${previous.line.text} ${shot.line.text}`
      previous.duration = SHOT_DURATION_MAX_SECONDS
      changed = true
    } else {
      merged.push(shot)
    }
  }
  broken = merged.map((shot, index) => ({ ...shot, number: index + 1 }))

  if (!changed) broken[0]!.duration = SHOT_DURATION_MAX_SECONDS + 2
  return broken
}

/** Keeps a rewritten line within its shot, so only the rewrite itself is a mistake. */
function fitDuration(shot: LlmShot): void {
  const neededDuration = minDurationForWordCount(countWords(shot.line!.text))
  if (neededDuration !== null) shot.duration = Math.max(shot.duration, neededDuration)
}

function personId(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '_')
}

/** Speeches with a direction in brackets inside the text, the text as the validator reads it. */
function speechesWithDirections(sceneText: string) {
  return sceneText.split(/\r?\n/).flatMap((line) => {
    const speech = SPEECH_START.exec(line.trim())
    const direction = speech ? /\(([^)]*)\)/.exec(speech[2]!) : null
    if (!speech || !direction) return []
    const text = speech[2]!
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return [{ speakerName: speech[1]!.trim(), direction: direction[1]!.trim(), text }]
  })
}
