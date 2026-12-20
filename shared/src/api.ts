import { z } from 'zod'
import type { Character } from './characters.ts'
import { type Issue, type Scene, type Shot, type Take, shotSizeSchema } from './domain.ts'
import {
  LINE_TEXT_MAX_LENGTH,
  SCENE_TEXT_MAX_LENGTH,
  SCENE_TEXT_MIN_LENGTH,
  SHOT_ACTION_MAX_LENGTH,
  SHOT_SETTING_MAX_LENGTH,
  SHOT_VISUAL_NOTES_MAX_LENGTH,
} from './limits.ts'

const sceneTextSchema = z
  .string()
  .trim()
  .min(1, 'Вставте текст сцени, щоб розбити її на кадри.')
  .min(
    SCENE_TEXT_MIN_LENGTH,
    `Текст сцени закороткий: потрібно щонайменше ${SCENE_TEXT_MIN_LENGTH} символів.`,
  )
  .max(
    SCENE_TEXT_MAX_LENGTH,
    `Текст сцени задовгий: максимум ${SCENE_TEXT_MAX_LENGTH} символів. Розбийте його на кілька сцен.`,
  )

export const createSceneRequestSchema = z.object({ text: sceneTextSchema })

export const retrySplitRequestSchema = z.object({ text: sceneTextSchema.optional() })
export type RetrySplitRequest = z.infer<typeof retrySplitRequestSchema>

export const editShotRequestSchema = z
  .object({
    action: z
      .string()
      .trim()
      .min(1, 'Опишіть, що відбувається в кадрі.')
      .max(SHOT_ACTION_MAX_LENGTH, `Дія задовга: максимум ${SHOT_ACTION_MAX_LENGTH} символів.`)
      .optional(),
    line: z
      .object({
        speaker: z.string().min(1),
        text: z
          .string()
          .trim()
          .min(1, 'Напишіть репліку або оберіть «Без репліки».')
          .max(LINE_TEXT_MAX_LENGTH, `Репліка задовга: максимум ${LINE_TEXT_MAX_LENGTH} символів.`),
      })
      .nullable()
      .optional(),
    duration: z.number().optional(),
    shotSize: shotSizeSchema.optional(),
    setting: z
      .string()
      .trim()
      .min(1, 'Опишіть місце, час і світло: без них кадри після зміни часу вийдуть однаковими.')
      .max(
        SHOT_SETTING_MAX_LENGTH,
        `Опис місця задовгий: максимум ${SHOT_SETTING_MAX_LENGTH} символів.`,
      )
      .optional(),
    /** Empty means the characters look as in the character sheet. */
    visualNotes: z
      .string()
      .trim()
      .max(
        SHOT_VISUAL_NOTES_MAX_LENGTH,
        `Опис змін у вигляді задовгий: максимум ${SHOT_VISUAL_NOTES_MAX_LENGTH} символів.`,
      )
      .optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), 'Немає що зберігати.')
export type EditShotRequest = z.infer<typeof editShotRequestSchema>

export const generateTakesRequestSchema = z.object({ shotStatus: z.enum(['idle', 'error']) })
export type GenerateTakesRequest = z.infer<typeof generateTakesRequestSchema>

export const pickTakeRequestSchema = z.object({ takeId: z.string().min(1).nullable() })
export type PickTakeRequest = z.infer<typeof pickTakeRequestSchema>

export interface QueueSnapshot {
  concurrency: number
  runningTakeIds: string[]
  /** FIFO order: index 0 starts next. */
  queuedTakeIds: string[]
}

export interface BoardState {
  characters: Character[]
  scenes: Scene[]
  shots: Shot[]
  takes: Take[]
  queue: QueueSnapshot
}

/**
 * The event stream sends a named `heartbeat` event this often. A client that hears nothing for
 * SSE_SILENCE_LIMIT_MILLISECONDS treats the stream as dead and reconnects: a proxy can keep a
 * stream open after the server behind it is gone, and the browser never notices by itself.
 */
export const SSE_HEARTBEAT_MILLISECONDS = 10_000
export const SSE_SILENCE_LIMIT_MILLISECONDS = 25_000

/** Server-sent events: every change carries the whole updated entity. */
export type BoardEvent =
  | { type: 'scene'; scene: Scene }
  | { type: 'shot'; shot: Shot }
  | { type: 'take'; take: Take }
  | { type: 'queue'; queue: QueueSnapshot }
  | { type: 'character'; character: Character }
  /** Deleted from the cast; no shot used it. */
  | { type: 'characterDeleted'; characterId: string }
  /** The scene, its shots and their takes are gone. */
  | { type: 'sceneDeleted'; sceneId: string }

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    issues?: Issue[]
  }
}
