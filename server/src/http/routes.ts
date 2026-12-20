import { Router, type NextFunction, type Request, type Response } from 'express'
import type { z } from 'zod'
import {
  type ApiErrorBody,
  createCharacterRequestSchema,
  createSceneRequestSchema,
  editCharacterRequestSchema,
  editShotRequestSchema,
  generateTakesRequestSchema,
  pickTakeRequestSchema,
  retrySplitRequestSchema,
} from '@storyboard/shared'
import { BoardError } from '../board/boardError.ts'
import type { BoardService } from '../board/boardService.ts'

/** Thin HTTP layer: parse the body, call the service, send JSON. */
export function createBoardRouter(board: BoardService): Router {
  const router = Router()

  router.get('/state', (_request, response) => {
    response.json(board.getState())
  })

  router.post('/characters', (request, response) => {
    const body = parseBody(createCharacterRequestSchema, request)
    response.status(201).json(board.createCharacter(body))
  })

  router.patch('/characters/:characterId', (request, response) => {
    const body = parseBody(editCharacterRequestSchema, request)
    response.json(board.editCharacter(param(request, 'characterId'), body))
  })

  router.delete('/characters/:characterId', (request, response) => {
    board.deleteCharacter(param(request, 'characterId'))
    response.status(204).end()
  })

  router.post('/scenes', (request, response) => {
    const body = parseBody(createSceneRequestSchema, request)
    response.status(202).json(board.createScene(body.text))
  })

  router.post('/scenes/:sceneId/split', (request, response) => {
    const body = parseBody(retrySplitRequestSchema, request)
    response.status(202).json(board.retrySplit(param(request, 'sceneId'), body.text))
  })

  router.post('/scenes/:sceneId/generate', (request, response) => {
    const body = parseBody(generateTakesRequestSchema, request)
    const takes = board.generateTakes(param(request, 'sceneId'), body.shotStatus)
    response.json({ queuedTakeCount: takes.length })
  })

  router.delete('/scenes/:sceneId', (request, response) => {
    board.deleteScene(param(request, 'sceneId'))
    response.status(204).end()
  })

  router.patch('/shots/:shotId', (request, response) => {
    const body = parseBody(editShotRequestSchema, request)
    response.json(board.editShot(param(request, 'shotId'), body))
  })

  router.post('/shots/:shotId/takes', (request, response) => {
    response.status(201).json(board.addTake(param(request, 'shotId')))
  })

  router.put('/shots/:shotId/pick', (request, response) => {
    const body = parseBody(pickTakeRequestSchema, request)
    response.json(board.pickTake(param(request, 'shotId'), body.takeId))
  })

  return router
}

function param(request: Request, name: string): string {
  return String(request.params[name])
}

class RequestValidationError extends Error {}

function parseBody<Schema extends z.ZodType>(schema: Schema, request: Request): z.infer<Schema> {
  const result = schema.safeParse(request.body ?? {})
  if (!result.success) {
    throw new RequestValidationError(result.error.issues[0]?.message ?? 'Некоректний запит.')
  }
  return result.data
}

/** Every failure leaves as { error: { code, message } } with a message the UI can show. */
export function errorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
): void {
  let status = 500
  let body: ApiErrorBody = {
    error: { code: 'internal', message: 'Щось пішло не так на сервері. Спробуйте ще раз.' },
  }
  if (error instanceof BoardError) {
    status = error.httpStatus
    body = {
      error: {
        code: error.code,
        message: error.message,
        ...(error.issues ? { issues: error.issues } : {}),
      },
    }
  } else if (error instanceof RequestValidationError) {
    status = 400
    body = { error: { code: 'invalid_request', message: error.message } }
  } else if (isMalformedJson(error)) {
    status = 400
    body = { error: { code: 'invalid_request', message: 'Тіло запиту — не JSON.' } }
  } else {
    console.error(error)
  }
  response.status(status).json(body)
}

function isMalformedJson(error: unknown): boolean {
  return error instanceof SyntaxError && (error as { type?: string }).type === 'entity.parse.failed'
}
