import { describe, expect, it, vi } from 'vitest'
import { SAMPLE_SCENE_TEXT, type SplitProgress } from '@storyboard/shared'
import { sampleShots } from './support/sampleShots.ts'
import { LlmProviderError } from '../src/llm/llmClient.ts'
import { splitScene } from '../src/llm/splitScene.ts'
import { scriptedLlmClient } from './support/scriptedLlmClient.ts'
import { SAMPLE_CHARACTERS } from '@storyboard/shared/testing'

const valid = JSON.stringify({ shots: sampleShots() })

function invalid() {
  const shots = sampleShots()
  shots[8]!.characters.push('waiter')
  shots[3]!.duration = 2
  return JSON.stringify({ shots })
}

function run(answers: Array<string | Error>, onProgress?: (progress: SplitProgress) => void) {
  const scripted = scriptedLlmClient(answers)
  const sleep = vi.fn(async () => {})
  const result = splitScene({
    sceneText: SAMPLE_SCENE_TEXT,
    characters: SAMPLE_CHARACTERS,
    llmClient: scripted.client,
    onProgress,
    sleep,
  })
  return { result, requests: scripted.requests, sleep }
}

describe('splitScene', () => {
  it('returns shots after one call when the first answer is valid', async () => {
    const { result, requests } = run([valid])
    const outcome = await result
    expect(outcome.ok).toBe(true)
    expect(requests).toHaveLength(1)
    expect(outcome.attempts).toMatchObject([{ attemptNumber: 1, issues: [], providerError: null }])
  })

  it('sends the problems back and accepts the repaired answer', async () => {
    const { result, requests } = run([invalid(), valid])
    const outcome = await result

    expect(outcome.ok).toBe(true)
    expect(requests).toHaveLength(2)
    const repair = requests[1]!.turns
    expect(repair.map((turn) => turn.role)).toEqual(['user', 'model', 'user'])
    expect(repair[1]!.text).toBe(invalid())
    expect(repair[2]!.text).toContain('Shot 9: "waiter" is not in the character list')
    expect(repair[2]!.text).toContain(
      'Shot 4: the line has 10 words, but a 2-second shot fits at most 5',
    )
    expect(outcome.attempts.map((attempt) => attempt.issues.length)).toEqual([2, 0])
  })

  it('gives up after 3 answers, never asks a 4th time, and keeps the last problems', async () => {
    const { result, requests } = run([invalid(), invalid(), invalid(), valid])
    const outcome = await result

    expect(requests).toHaveLength(3)
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.failure.kind).toBe('validation')
    expect(outcome.failure.message).toContain('за 3 спроби')
    expect(outcome.failure.issues.map((issue) => issue.code)).toEqual([
      'line_too_long',
      'unknown_character',
    ])
    expect(outcome.attempts).toHaveLength(3)
  })

  it('treats a non-JSON answer as a fixable problem', async () => {
    const { result, requests } = run(['Sure! Here are your shots…', valid])
    expect((await result).ok).toBe(true)
    expect(requests[1]!.turns[2]!.text).toContain('not valid JSON')
  })

  it('retries a rate limit once without spending a repair attempt', async () => {
    const { result, requests, sleep } = run([
      new LlmProviderError('rate_limit', '429'),
      invalid(),
      valid,
    ])
    const outcome = await result
    expect(outcome.ok).toBe(true)
    expect(requests).toHaveLength(3)
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(outcome.attempts).toHaveLength(2)
  })

  it('fails as a provider problem when the retry also fails', async () => {
    const { result } = run([
      new LlmProviderError('unavailable', '503'),
      new LlmProviderError('unavailable', '503'),
    ])
    const outcome = await result
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.failure).toMatchObject({ kind: 'provider', issues: [] })
    expect(outcome.failure.message).toContain('перевантажений')
    expect(outcome.attempts[0]!.providerError).toBe('unavailable: 503')
  })

  it('does not retry a rejected API key', async () => {
    const { result, requests, sleep } = run([new LlmProviderError('auth', 'API key not valid')])
    const outcome = await result
    expect(requests).toHaveLength(1)
    expect(sleep).not.toHaveBeenCalled()
    expect(outcome.ok || outcome.failure.message).toContain('GEMINI_API_KEY')
  })

  it('reports progress for every phase of every attempt', async () => {
    const progress: SplitProgress[] = []
    await run([invalid(), valid], (update) => progress.push(update)).result
    expect(progress).toEqual([
      { attemptNumber: 1, previousAttemptIssueCount: 0, phase: 'calling' },
      { attemptNumber: 1, previousAttemptIssueCount: 0, phase: 'validating' },
      { attemptNumber: 2, previousAttemptIssueCount: 2, phase: 'calling' },
      { attemptNumber: 2, previousAttemptIssueCount: 2, phase: 'validating' },
    ])
  })

  it('reports every finished attempt as it happens', async () => {
    const scripted = scriptedLlmClient([invalid(), valid])
    const seen: number[] = []
    await splitScene({
      sceneText: SAMPLE_SCENE_TEXT,
      characters: SAMPLE_CHARACTERS,
      llmClient: scripted.client,
      onAttempt: (attempt) => seen.push(attempt.issues.length),
    })
    expect(seen).toEqual([2, 0])
  })

  it('sends the rules, the characters and the response schema', async () => {
    const { result, requests } = run([valid])
    await result
    const request = requests[0]!
    expect(request.systemInstruction).toContain('6 s → at most 15 words')
    expect(request.systemInstruction).toContain('"id": "claire"')
    expect(request.turns[0]!.text).toContain('INT. ROOFTOP RESTAURANT')
    expect(request.responseJsonSchema).toMatchObject({ type: 'object', required: ['shots'] })
    expect(request.responseJsonSchema).not.toHaveProperty('$schema')
  })
})
