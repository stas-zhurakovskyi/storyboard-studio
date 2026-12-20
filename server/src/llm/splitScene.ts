import { z } from 'zod'
import {
  type Character,
  type Issue,
  type LlmAttempt,
  type SplitFailure,
  type SplitProgress,
  MAX_SPLIT_ATTEMPTS,
} from '@storyboard/shared'
import { sleep as realSleep } from '../sleep.ts'
import {
  type LlmClient,
  type LlmTurn,
  asProviderError,
  providerErrorToUserText,
} from './llmClient.ts'
import { buildRepairMessage, buildSceneMessage, buildSystemInstruction } from './prompts.ts'
import { type LlmShot, llmSplitResponseSchema } from './llmResponse.ts'
import { validateSplitResponse } from './validateSplitResponse.ts'

export type SplitSceneResult =
  | { ok: true; shots: LlmShot[]; attempts: LlmAttempt[] }
  | { ok: false; failure: SplitFailure; attempts: LlmAttempt[] }

export interface SplitSceneOptions {
  sceneText: string
  characters: readonly Character[]
  llmClient: LlmClient
  onProgress?: (progress: SplitProgress) => void
  /** Called after every finished attempt, so the producer sees each answer's problems live. */
  onAttempt?: (attempt: LlmAttempt) => void
  /** Pause before the single retry of a rate-limited or unavailable provider. */
  providerRetryDelayMilliseconds?: number
  sleep?: (milliseconds: number) => Promise<void>
  now?: () => number
}

/** Structured-output schema for Gemini, derived from the same zod schema the validator uses. */
const { $schema: _schemaDialect, ...RESPONSE_JSON_SCHEMA } = z.toJSONSchema(
  llmSplitResponseSchema,
  {
    target: 'draft-2020-12',
  },
) as Record<string, unknown>

/**
 * Scene → validated shots. At most MAX_SPLIT_ATTEMPTS LLM answers: the first plus repair
 * requests that list every problem found by code. Provider failures (no answer at all) are a
 * separate path: one backoff retry that does not use up a repair attempt, then give up.
 */
export async function splitScene({
  sceneText,
  characters,
  llmClient,
  onProgress,
  onAttempt,
  providerRetryDelayMilliseconds = 3000,
  sleep = realSleep,
  now = Date.now,
}: SplitSceneOptions): Promise<SplitSceneResult> {
  const systemInstruction = buildSystemInstruction(characters)
  const turns: LlmTurn[] = [{ role: 'user', text: buildSceneMessage(sceneText) }]
  const attempts: LlmAttempt[] = []
  const record = (
    attemptNumber: number,
    startedAt: number,
    result: Pick<LlmAttempt, 'rawResponse' | 'issues' | 'providerError'>,
  ) => {
    const attempt: LlmAttempt = {
      attemptNumber,
      durationMilliseconds: now() - startedAt,
      ...result,
    }
    attempts.push(attempt)
    onAttempt?.(attempt)
  }
  let lastIssues: Issue[] = []

  for (let attemptNumber = 1; attemptNumber <= MAX_SPLIT_ATTEMPTS; attemptNumber += 1) {
    const progress = { attemptNumber, previousAttemptIssueCount: lastIssues.length }
    onProgress?.({ ...progress, phase: 'calling' })
    const startedAt = now()
    const request = {
      systemInstruction,
      turns: [...turns],
      responseJsonSchema: RESPONSE_JSON_SCHEMA,
    }

    let rawResponse: string
    try {
      rawResponse = await completeWithOneRetry(
        llmClient,
        request,
        providerRetryDelayMilliseconds,
        sleep,
      )
    } catch (error) {
      const providerError = asProviderError(error)
      record(attemptNumber, startedAt, {
        rawResponse: null,
        issues: [],
        providerError: `${providerError.kind}: ${providerError.message}`,
      })
      return {
        ok: false,
        attempts,
        failure: { kind: 'provider', message: providerErrorToUserText(providerError), issues: [] },
      }
    }

    onProgress?.({ ...progress, phase: 'validating' })
    const validation = validateSplitResponse(rawResponse, characters, sceneText)
    record(attemptNumber, startedAt, {
      rawResponse,
      issues: validation.ok ? [] : validation.issues,
      providerError: null,
    })
    if (validation.ok) return { ok: true, shots: validation.shots, attempts }

    lastIssues = validation.issues
    turns.push(
      { role: 'model', text: rawResponse },
      { role: 'user', text: buildRepairMessage(lastIssues, characters) },
    )
  }

  return {
    ok: false,
    attempts,
    failure: {
      kind: 'validation',
      message: `Gemini не зміг правильно розбити сцену за ${MAX_SPLIT_ATTEMPTS} спроби.`,
      issues: lastIssues,
    },
  }
}

async function completeWithOneRetry(
  llmClient: LlmClient,
  request: Parameters<LlmClient['complete']>[0],
  retryDelayMilliseconds: number,
  sleep: (milliseconds: number) => Promise<void>,
): Promise<string> {
  try {
    return await llmClient.complete(request)
  } catch (error) {
    const providerError = asProviderError(error)
    if (!providerError.retryable) throw providerError
    await sleep(retryDelayMilliseconds)
    return llmClient.complete(request)
  }
}
