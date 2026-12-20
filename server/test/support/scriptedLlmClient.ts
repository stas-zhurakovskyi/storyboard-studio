import type { LlmClient, LlmRequest } from '../../src/llm/llmClient.ts'

/** Returns the scripted answers in order (an Error entry is thrown) and records every request. */
export function scriptedLlmClient(answers: Array<string | Error>) {
  const requests: LlmRequest[] = []
  const client: LlmClient = {
    async complete(request) {
      requests.push(structuredClone(request))
      const answer = answers[requests.length - 1]
      if (answer === undefined) throw new Error(`Unexpected LLM call #${requests.length}`)
      if (answer instanceof Error) throw answer
      return answer
    },
  }
  return { client, requests }
}
