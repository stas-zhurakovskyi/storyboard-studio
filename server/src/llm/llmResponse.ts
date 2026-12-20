import { z } from 'zod'
import {
  LINE_TEXT_MAX_LENGTH,
  SHOT_ACTION_MAX_LENGTH,
  SHOT_DURATION_MAX_SECONDS,
  SHOT_DURATION_MIN_SECONDS,
  SHOT_SETTING_MAX_LENGTH,
  SHOT_VISUAL_NOTES_MAX_LENGTH,
  shotSizeSchema,
} from '@storyboard/shared'

/**
 * Shape of the LLM answer. It doubles as the JSON Schema sent to Gemini (structured output),
 * so descriptions are written for the model. Business rules (duration range, word limits,
 * known characters) are checked separately in validateSplitResponse: the API ignores most
 * constraints and cannot express "words ≤ duration × 2.5" at all.
 */
export const llmShotSchema = z.object({
  number: z.number().describe('Position of the shot in the scene: 1, 2, 3… without gaps.'),
  duration: z
    .number()
    .describe(
      `Whole seconds from ${SHOT_DURATION_MIN_SECONDS} to ${SHOT_DURATION_MAX_SECONDS}. Long enough for the line, if any.`,
    ),
  shotSize: shotSizeSchema.describe('Camera framing of the shot.'),
  characters: z
    .array(z.string())
    .describe(
      'Ids of the known characters visible in the frame. Only ids from the character list.',
    ),
  action: z
    .string()
    .trim()
    .min(1)
    .max(SHOT_ACTION_MAX_LENGTH)
    .describe('What we see, in English, present tense, one or two sentences.'),
  line: z
    .object({
      speaker: z.string().describe('Id of the speaking character. May be off-screen.'),
      text: z
        .string()
        .trim()
        .min(1)
        .max(LINE_TEXT_MAX_LENGTH)
        .describe('Exact words from the script, never paraphrased.'),
    })
    .nullable()
    .describe('Dialogue spoken during this shot, or null.'),
  setting: z
    .string()
    .trim()
    .min(1)
    .max(SHOT_SETTING_MAX_LENGTH)
    .describe('Place, time and light, e.g. "rooftop restaurant, evening, city lights".'),
  visualNotes: z
    .string()
    .trim()
    .max(SHOT_VISUAL_NOTES_MAX_LENGTH)
    .describe('How characters look different from the character sheet in this shot, or "".'),
})
export type LlmShot = z.infer<typeof llmShotSchema>

export const llmSplitResponseSchema = z.object({
  shots: z.array(llmShotSchema),
})
