import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createApp } from '../../src/app.ts'
import { BoardService } from '../../src/board/boardService.ts'
import type { LlmClient } from '../../src/llm/llmClient.ts'
import { createMockLlmClient } from './mockLlmClient.ts'
import { JsonStore } from '../../src/storage/jsonStore.ts'
import { controlledGenerator } from './controlledGenerator.ts'
import { SAMPLE_CHARACTERS } from '@storyboard/shared/testing'

export interface TestBoardOptions {
  llmClient?: LlmClient
  directory?: string
}

/** A real BoardService on a temp JSON file, a mock LLM with no delay and a controlled generator. */
export async function createTestBoard(options: TestBoardOptions = {}) {
  const directory = options.directory ?? (await mkdtemp(path.join(tmpdir(), 'storyboard-test-')))
  const filePath = path.join(directory, 'db.json')
  const store = await JsonStore.open(filePath, () => {})
  const generator = controlledGenerator()
  let idCounter = 0
  let clock = Date.parse('2026-12-19T10:00:00.000Z')
  const board = new BoardService({
    store,
    seedCharacters: SAMPLE_CHARACTERS,
    llmClient:
      options.llmClient ??
      createMockLlmClient({
        characters: () => SAMPLE_CHARACTERS,
        scenario: 'valid',
        sleep: async () => {},
      }),
    generateImage: generator.generate,
    generationConcurrency: 3,
    createId: () => `id${++idCounter}`,
    now: () => new Date((clock += 1000)),
    splitSleep: async () => {},
  })
  const app = createApp({ board })
  return {
    board,
    store,
    generator,
    app,
    directory,
    filePath,
    cleanup: async () => {
      await store.flush()
      await rm(directory, { recursive: true, force: true })
    },
  }
}
