import express from 'express'
import type { BoardService } from './board/boardService.ts'
import { createEventsHandler } from './http/events.ts'
import { createBoardRouter, errorHandler } from './http/routes.ts'

export interface AppDependencies {
  board: BoardService
}

/** Builds the Express app without listening, so tests can drive it with supertest. */
export function createApp({ board }: AppDependencies) {
  const app = express()
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })
  app.get('/api/events', createEventsHandler(board.events))
  app.use('/api', createBoardRouter(board))

  app.use('/api', (_request, response) => {
    response
      .status(404)
      .json({ error: { code: 'not_found', message: 'Такого запиту сервер не знає.' } })
  })
  app.use(errorHandler)

  return app
}
