import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { characterSchema } from '@storyboard/shared'
import { BoardService } from './board/boardService.ts'
import type { ServerConfig } from './config.ts'
import { createFakeImageGenerator } from './generation/fakeImageGenerator.ts'
import { GENERATION_CONCURRENCY } from './generation/generationQueue.ts'
import { createGeminiClient } from './llm/geminiClient.ts'
import { JsonStore } from './storage/jsonStore.ts'

/** The starting cast; once the board has characters they live (and change) in db.json. */
const CHARACTERS_FILE = path.resolve(import.meta.dirname, '../data/characters.json')

/** Where db.json lives: server/data, next to the starting cast. */
const DATA_DIRECTORY = path.resolve(import.meta.dirname, '../data')

/** Wires the real dependencies from the configuration. */
export async function createBoard(
  config: ServerConfig,
): Promise<{ board: BoardService; store: JsonStore }> {
  const seedCharacters = z
    .array(characterSchema)
    .parse(JSON.parse(await readFile(CHARACTERS_FILE, 'utf8')))
  const store = await JsonStore.open(path.join(DATA_DIRECTORY, 'db.json'))

  const board = new BoardService({
    store,
    seedCharacters,
    llmClient: createGeminiClient({ apiKey: config.geminiApiKey, model: config.geminiModel }),
    generateImage: createFakeImageGenerator(),
    generationConcurrency: GENERATION_CONCURRENCY,
  })
  board.recover()
  return { board, store }
}
