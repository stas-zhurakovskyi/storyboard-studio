import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.ts'
import { createTestBoard } from './support/testBoard.ts'

describe('GET /api/health', () => {
  let cleanup: () => Promise<void> = async () => {}
  afterEach(() => cleanup())

  it('answers 200', async () => {
    const testBoard = await createTestBoard()
    cleanup = testBoard.cleanup

    const response = await request(testBoard.app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok' })
  })

  it('answers unknown API routes with a JSON error', async () => {
    const testBoard = await createTestBoard()
    cleanup = testBoard.cleanup

    const response = await request(testBoard.app).get('/api/nope')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('not_found')
  })
})

describe('loadConfig', () => {
  it('treats empty values from a copied .env.example as unset', () => {
    const config = loadConfig({ GEMINI_API_KEY: '', GEMINI_MODEL: '', PORT: '' })

    expect(config).toEqual({
      geminiApiKey: '',
      geminiModel: 'gemini-helium',
      port: 3001,
    })
  })

  it('names the variable that is wrong', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/)
  })
})
