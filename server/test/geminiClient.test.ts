import { describe, expect, it } from 'vitest'
import {
  buildInteractionParams,
  createGeminiClient,
  toProviderError,
} from '../src/llm/geminiClient.ts'

function httpError(status: number, message = `HTTP ${status}`) {
  return Object.assign(new Error(message), { status })
}

describe('toProviderError', () => {
  it.each([
    [httpError(401), 'auth', false],
    [httpError(400, 'API key not valid. Please pass a valid API key.'), 'auth', false],
    [httpError(429), 'rate_limit', true],
    [httpError(503), 'unavailable', true],
    [httpError(404, 'models/gemini-x is not found'), 'bad_request', false],
    [Object.assign(new Error('Request timed out'), { name: 'TimeoutError' }), 'timeout', true],
    [new TypeError('fetch failed'), 'network', true],
    [new Error('something odd'), 'unknown', false],
  ])('%s → %s', (error, kind, retryable) => {
    const providerError = toProviderError(error)
    expect(providerError.kind).toBe(kind)
    expect(providerError.retryable).toBe(retryable)
  })
})

describe('createGeminiClient', () => {
  it('fails clearly without an API key, before any network call', async () => {
    const client = createGeminiClient({ apiKey: '', model: 'gemini-helium' })
    await expect(
      client.complete({ systemInstruction: '', turns: [], responseJsonSchema: {} }),
    ).rejects.toMatchObject({
      kind: 'not_configured',
    })
  })
})

describe('buildInteractionParams', () => {
  it('replays the conversation, asks for JSON by schema and opts out of storage', () => {
    const params = buildInteractionParams(
      {
        systemInstruction: 'rules',
        turns: [
          { role: 'user', text: 'scene' },
          { role: 'model', text: '{"shots":[]}' },
          { role: 'user', text: 'fix it' },
        ],
        responseJsonSchema: { type: 'object' },
      },
      'gemini-helium',
    )
    expect(params).toMatchObject({
      model: 'gemini-helium',
      system_instruction: 'rules',
      store: false,
      response_format: { type: 'text', mime_type: 'application/json', schema: { type: 'object' } },
    })
    expect(params.input.map((step) => step.type)).toEqual([
      'user_input',
      'model_output',
      'user_input',
    ])
    expect(params.input[2]!.content[0]!.text).toBe('fix it')
  })
})
