import { GoogleGenAI } from '@google/genai'
import { type LlmClient, LlmProviderError, type LlmRequest } from './llmClient.ts'

export interface GeminiClientOptions {
  apiKey: string
  model: string
  timeoutMilliseconds?: number
}

/** Interactions API request for one split attempt. Exported for tests. */
export function buildInteractionParams(request: LlmRequest, model: string) {
  return {
    model,
    system_instruction: request.systemInstruction,
    input: request.turns.map((turn) => ({
      type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
      content: [{ type: 'text' as const, text: turn.text }],
    })),
    response_format: {
      type: 'text' as const,
      mime_type: 'application/json',
      schema: request.responseJsonSchema,
    },
    // Splitting needs some planning (long speeches, word limits) but not deep reasoning.
    generation_config: { thinking_level: 'low' },
    // Do not keep the screenplay on Google's side; the full history is resent each turn instead.
    store: false,
  }
}

export function createGeminiClient({
  apiKey,
  model,
  timeoutMilliseconds = 60_000,
}: GeminiClientOptions): LlmClient {
  const client = apiKey ? new GoogleGenAI({ apiKey }) : null

  return {
    async complete(request) {
      if (!client) throw new LlmProviderError('not_configured', 'GEMINI_API_KEY is empty')
      try {
        const interaction = await client.interactions.create(
          buildInteractionParams(request, model),
          {
            timeout_ms: timeoutMilliseconds,
            // Retries are ours (splitScene): one backoff retry, visible in the attempt log.
            retries: { strategy: 'none' },
          },
        )
        return interaction.output_text ?? ''
      } catch (error) {
        throw toProviderError(error)
      }
    },
  }
}

/** Maps SDK/HTTP failures to the few cases the producer needs to tell apart. */
export function toProviderError(error: unknown): LlmProviderError {
  if (error instanceof LlmProviderError) return error
  const message = error instanceof Error ? error.message : String(error)
  const name = error instanceof Error ? error.name : ''
  const status = readStatus(error)

  if (status === 401 || status === 403 || /api[ _-]?key/i.test(message)) {
    return new LlmProviderError('auth', message, { cause: error })
  }
  if (status === 429) return new LlmProviderError('rate_limit', message, { cause: error })
  if (status !== undefined && status >= 500)
    return new LlmProviderError('unavailable', message, { cause: error })
  if (status === 400 || status === 404)
    return new LlmProviderError('bad_request', message, { cause: error })
  if (/timeout|timed out|abort/i.test(`${name} ${message}`)) {
    return new LlmProviderError('timeout', message, { cause: error })
  }
  if (
    /connection|network|fetch failed|ENOTFOUND|ECONNRESET|ECONNREFUSED/i.test(`${name} ${message}`)
  ) {
    return new LlmProviderError('network', message, { cause: error })
  }
  return new LlmProviderError('unknown', message, { cause: error })
}

function readStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const candidate =
    (error as { status?: unknown; statusCode?: unknown }).status ??
    (error as { statusCode?: unknown }).statusCode
  return typeof candidate === 'number' ? candidate : undefined
}
