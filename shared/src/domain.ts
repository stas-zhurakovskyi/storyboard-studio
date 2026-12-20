import { z } from 'zod'
import type { CharacterId } from './characters.ts'

export const SHOT_SIZES = ['wide', 'medium', 'close', 'detail'] as const
export const shotSizeSchema = z.enum(SHOT_SIZES)
export type ShotSize = z.infer<typeof shotSizeSchema>

export interface ShotLine {
  speaker: CharacterId
  text: string
}

export interface Shot {
  id: string
  sceneId: string
  /** 1..N, position in the scene. */
  number: number
  /** Whole seconds, 2..6. */
  duration: number
  shotSize: ShotSize
  /** Who is visible in the frame. A line's speaker may be off-screen (not listed here). */
  characters: CharacterId[]
  action: string
  line: ShotLine | null
  setting: string
  /** How the look differs from the character sheet, e.g. "Maya wears Claire's grey jacket". */
  visualNotes: string
  /** The take that goes into the cut ("Підтвердити"). */
  pickedTakeId: string | null
  editedAt: string | null
}

export type TakeStatus = 'queued' | 'generating' | 'done' | 'error'

export interface Take {
  id: string
  shotId: string
  /** 1, 2, 3… within the shot. */
  number: number
  status: TakeStatus
  /** Image prompt, fixed when generation starts (so edits made while queued are picked up). */
  prompt: string | null
  imageUrl: string | null
  error: string | null
  createdAt: string
  startedAt: string | null
}

export type SceneStatus = 'splitting' | 'ready' | 'failed'

export interface SplitProgress {
  attemptNumber: number
  phase: 'calling' | 'validating'
  /** How many problems the previous attempt had (0 on the first attempt). */
  previousAttemptIssueCount: number
}

/** Split progress as stored on the scene: plus when this split run started (for the elapsed timer). */
export interface SceneSplit extends SplitProgress {
  startedAt: string
}

export type SplitFailureKind = 'validation' | 'provider' | 'interrupted'

export interface SplitFailure {
  kind: SplitFailureKind
  /** One sentence for the producer, in Ukrainian. */
  message: string
  /** Problems of the last attempt (validation failures only). */
  issues: Issue[]
}

export interface LlmAttempt {
  attemptNumber: number
  durationMilliseconds: number
  rawResponse: string | null
  /** Empty when the attempt passed validation. */
  issues: Issue[]
  providerError: string | null
}

export interface Scene {
  id: string
  /** First line of the scene, e.g. "INT. ROOFTOP RESTAURANT — EVENING". */
  heading: string
  text: string
  status: SceneStatus
  split: SceneSplit | null
  failure: SplitFailure | null
  llmAttempts: LlmAttempt[]
  createdAt: string
}

export const ISSUE_CODES = [
  'invalid_json',
  'invalid_shape',
  'empty',
  'duration_range',
  'unknown_character',
  'unknown_speaker',
  'line_too_long',
  'numbering',
  'dialogue_mismatch',
  'unknown_script_speaker',
] as const
export type IssueCode = (typeof ISSUE_CODES)[number]

export interface Issue {
  /** Position of the shot in the response (1-based), or null for scene-wide problems. */
  shotNumber: number | null
  /** Path of the offending field, e.g. "line.text". */
  field: string
  code: IssueCode
  details: Record<string, string | number>
}
