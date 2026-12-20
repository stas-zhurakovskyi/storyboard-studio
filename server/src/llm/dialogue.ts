import type { Character, CharacterId, Issue } from '@storyboard/shared'

export interface ScriptSpeech {
  speakerName: string
  text: string
}

/** "CLAIRE: text" or "CLAIRE (V.O.): text" — speaker names are upper-case in screenplays. */
export const SPEECH_START = /^\s*([A-Z][A-Z0-9 .'’-]{0,40}?)\s*(?:\([^)]*\))?\s*:\s*(.*)$/

/** The speech so far ends a sentence, so an unbroken next line is action, not a wrapped line. */
const SENTENCE_END = /[.!?…—-]["”’»)]*$/
/** "(quietly)" inside a speech is a direction to the actor, not words to say. */
const PARENTHETICAL = /\([^)]*\)/g

/**
 * Pulls the dialogue out of a scene written as "NAME: text". A wrapped speech continues on the
 * next line while it has not ended a sentence; a blank line, the next speaker or a line after
 * a finished sentence ends it. Parentheticals are dropped. Returns [] for other formats, in
 * which case the dialogue check is skipped.
 */
export function extractScriptDialogue(sceneText: string): ScriptSpeech[] {
  const speeches: ScriptSpeech[] = []
  let current: ScriptSpeech | null = null
  for (const rawLine of sceneText.split(/\r?\n/)) {
    const line = rawLine.trim()
    const start = SPEECH_START.exec(line)
    if (start) {
      current = { speakerName: start[1]!.trim(), text: start[2]! }
      speeches.push(current)
    } else if (line === '' || (current && SENTENCE_END.test(current.text.trim()))) {
      current = null
    } else if (current) {
      current.text = `${current.text} ${line}`
    }
  }
  return speeches
    .map((speech) => ({
      ...speech,
      text: speech.text.replace(PARENTHETICAL, ' ').replace(/\s+/g, ' ').trim(),
    }))
    .filter((speech) => speech.text !== '')
}

/** Lower-case words without punctuation, so "Now." and "now" compare equal. */
export function normalizeForComparison(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^\p{L}\p{N}'\s]/gu, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^'+|'+$/g, ''))
    .filter(Boolean)
}

export function speakerIdForName(
  characters: readonly Character[],
  speakerName: string,
): CharacterId | null {
  const wanted = speakerName.toUpperCase()
  const match = characters.find(
    (character) => character.name.toUpperCase() === wanted || character.id.toUpperCase() === wanted,
  )
  return match?.id ?? null
}

interface ShotWithLine {
  line: { speaker: string; text: string } | null
}

const EXCERPT_WORDS = 8

/**
 * Checks that, for every known character, the lines in the shots (in order) are the script's
 * dialogue word for word: nothing dropped, paraphrased, invented or given to someone else.
 * Speeches of unknown speakers (e.g. a WAITER) are ignored: they cannot be shot lines.
 */
export function checkDialogueFidelity(
  shots: readonly ShotWithLine[],
  characters: readonly Character[],
  sceneText: string,
): Issue[] {
  const speeches = extractScriptDialogue(sceneText)
  if (speeches.length === 0) return []

  const expectedBySpeaker = new Map<CharacterId, string[]>()
  for (const speech of speeches) {
    const speakerId = speakerIdForName(characters, speech.speakerName)
    if (!speakerId) continue
    expectedBySpeaker.set(speakerId, [
      ...(expectedBySpeaker.get(speakerId) ?? []),
      ...normalizeForComparison(speech.text),
    ])
  }

  const receivedBySpeaker = new Map<CharacterId, { word: string; shotNumber: number }[]>()
  shots.forEach((shot, index) => {
    if (!shot.line) return
    const words = normalizeForComparison(shot.line.text).map((word) => ({
      word,
      shotNumber: index + 1,
    }))
    receivedBySpeaker.set(shot.line.speaker, [
      ...(receivedBySpeaker.get(shot.line.speaker) ?? []),
      ...words,
    ])
  })

  const issues: Issue[] = []
  const knownIds = new Set(characters.map((character) => character.id))
  const speakerIds = new Set([...expectedBySpeaker.keys(), ...receivedBySpeaker.keys()])
  for (const speakerId of speakerIds) {
    if (!knownIds.has(speakerId)) continue // reported as unknown_speaker
    const expected = expectedBySpeaker.get(speakerId) ?? []
    const received = receivedBySpeaker.get(speakerId) ?? []
    let divergence = 0
    while (
      divergence < expected.length &&
      divergence < received.length &&
      expected[divergence] === received[divergence]?.word
    ) {
      divergence += 1
    }
    if (divergence === expected.length && divergence === received.length) continue

    const lastShotNumber = received.at(-1)?.shotNumber ?? null
    issues.push({
      shotNumber: received[divergence]?.shotNumber ?? lastShotNumber,
      field: 'line.text',
      code: 'dialogue_mismatch',
      details: {
        speaker: speakerId,
        expectedText: expected.slice(divergence, divergence + EXCERPT_WORDS).join(' '),
        receivedText: received
          .slice(divergence, divergence + EXCERPT_WORDS)
          .map((entry) => entry.word)
          .join(' '),
      },
    })
  }
  return issues
}

/** Screenplay directions written like a speech ("CUT TO: …"): nobody says them. */
const NOT_SPEAKERS = new Set([
  'CUT TO',
  'SMASH CUT TO',
  'MATCH CUT TO',
  'DISSOLVE TO',
  'FADE IN',
  'FADE OUT',
  'FADE TO',
  'BACK TO',
  'INTERCUT',
  'LATER',
  'SUPER',
  'TITLE',
  'INSERT',
  'MONTAGE',
  'FLASHBACK',
  'CONTINUOUS',
])

/**
 * Speakers of the script who are not in the character list. No answer can fix this: a line
 * may belong only to a known character, and giving the words to someone else breaks the
 * script. Only the producer can add the character, fix a misspelt name or retell the line as
 * action, so the issue names a similar known character when there is one.
 */
export function checkScriptSpeakers(sceneText: string, characters: readonly Character[]): Issue[] {
  const unknownSpeakers = new Set(
    extractScriptDialogue(sceneText)
      .map((speech) => speech.speakerName.toUpperCase())
      .filter((name) => !NOT_SPEAKERS.has(name) && !speakerIdForName(characters, name)),
  )
  return [...unknownSpeakers].map((speakerName) => ({
    shotNumber: null,
    field: 'line.speaker',
    code: 'unknown_script_speaker',
    details: { speakerName, similarName: similarCharacterName(characters, speakerName) ?? '' },
  }))
}

/** "CLAIR" → Claire, "MAYA STONE" → Maya; short names allow one typo, longer ones two. */
function similarCharacterName(
  characters: readonly Character[],
  speakerName: string,
): string | null {
  const firstWord = speakerName.split(/\s+/)[0]
  const similar = characters.find((character) => {
    const name = character.name.toUpperCase()
    const allowedTypos = name.length < 5 ? 1 : 2
    return name === firstWord || editDistance(name, speakerName) <= allowedTypos
  })
  return similar?.name ?? null
}

/** Levenshtein distance: insertions, deletions and replacements needed to turn one word into another. */
function editDistance(from: string, to: string): number {
  let previous = Array.from({ length: to.length + 1 }, (_, index) => index)
  for (let row = 1; row <= from.length; row += 1) {
    const current = [row]
    for (let column = 1; column <= to.length; column += 1) {
      const replacement = previous[column - 1]! + (from[row - 1] === to[column - 1] ? 0 : 1)
      current.push(Math.min(previous[column]! + 1, current[column - 1]! + 1, replacement))
    }
    previous = current
  }
  return previous[to.length]!
}
