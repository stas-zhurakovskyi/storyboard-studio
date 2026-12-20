/** Provider-agnostic LLM contract: the split loop depends on this, never on an SDK. */
export interface LlmTurn {
  role: 'user' | 'model'
  text: string
}

export interface LlmRequest {
  systemInstruction: string
  /** Full conversation: the scene, then (previous answer, repair request) pairs. */
  turns: LlmTurn[]
  /** JSON Schema for structured output. */
  responseJsonSchema: Record<string, unknown>
}

export interface LlmClient {
  /**
   * Resolves with the raw text of the answer (possibly empty or not JSON: the validator decides).
   * Rejects with LlmProviderError: each adapter maps its own SDK failures.
   */
  complete(request: LlmRequest): Promise<string>
}

export type LlmProviderErrorKind =
  | 'not_configured'
  | 'auth'
  | 'rate_limit'
  | 'unavailable'
  | 'timeout'
  | 'network'
  | 'bad_request'
  | 'unknown'

const RETRYABLE_KINDS: ReadonlySet<LlmProviderErrorKind> = new Set([
  'rate_limit',
  'unavailable',
  'timeout',
  'network',
])

/** A failure to get any answer from the provider (as opposed to a bad answer). */
export class LlmProviderError extends Error {
  readonly kind: LlmProviderErrorKind
  readonly retryable: boolean

  constructor(kind: LlmProviderErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'LlmProviderError'
    this.kind = kind
    this.retryable = RETRYABLE_KINDS.has(kind)
  }
}

/** Anything else an adapter let through (a bug, not a provider answer) counts as unknown. */
export function asProviderError(error: unknown): LlmProviderError {
  if (error instanceof LlmProviderError) return error
  const message = error instanceof Error ? error.message : String(error)
  return new LlmProviderError('unknown', message, { cause: error })
}

/** What the producer sees when the provider fails: what happened and what to do. */
export function providerErrorToUserText(error: LlmProviderError): string {
  switch (error.kind) {
    case 'not_configured':
      return 'Не налаштовано GEMINI_API_KEY. Додайте ключ у файл .env (безкоштовно на aistudio.google.com/apikey) і перезапустіть сервер.'
    case 'auth':
      return 'Gemini відхилив API-ключ. Перевірте GEMINI_API_KEY у файлі .env і перезапустіть сервер.'
    case 'rate_limit':
      return 'Вичерпано ліміт запитів до Gemini (на безкоштовному ключі він невеликий). Спробуйте за хвилину.'
    case 'unavailable':
      return 'Gemini зараз перевантажений або недоступний. Спробуйте за хвилину.'
    case 'timeout':
      return 'Gemini не відповів вчасно. Спробуйте ще раз.'
    case 'network':
      return "Немає зв'язку з Gemini. Перевірте інтернет і спробуйте ще раз."
    case 'bad_request':
      return `Gemini відхилив запит (${error.message}). Перевірте GEMINI_MODEL у файлі .env.`
    case 'unknown':
      return `Не вдалося отримати відповідь від Gemini: ${error.message}`
  }
}
