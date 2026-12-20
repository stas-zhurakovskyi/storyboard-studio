import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import {
  type BoardState,
  CHARACTER_DELETE_DURING_SPLIT_MESSAGE,
  SAMPLE_SCENE_TEXT,
  SHOT_LOCKED_MESSAGE,
  TAKE_LIMIT_MESSAGE,
} from '@storyboard/shared'
import { createMockLlmClient } from './support/mockLlmClient.ts'
import { flushPromises } from './support/controlledGenerator.ts'
import { createTestBoard } from './support/testBoard.ts'
import { SAMPLE_CHARACTERS } from '@storyboard/shared/testing'

type TestBoard = Awaited<ReturnType<typeof createTestBoard>>
let current: TestBoard | null = null
afterEach(async () => {
  await current?.cleanup()
  current = null
})

async function boardWithReadyScene(options?: Parameters<typeof createTestBoard>[0]) {
  current = await createTestBoard(options)
  const created = await request(current.app).post('/api/scenes').send({ text: SAMPLE_SCENE_TEXT })
  await current.board.whenIdle()
  return { ...current, sceneId: created.body.id as string, state: () => current!.board.getState() }
}

function shotsOf(state: BoardState) {
  return [...state.shots].sort((left, right) => left.number - right.number)
}

describe('board API', () => {
  it('creates a scene that is split in the background into validated shots', async () => {
    current = await createTestBoard()
    const response = await request(current.app)
      .post('/api/scenes')
      .send({ text: SAMPLE_SCENE_TEXT })

    expect(response.status).toBe(202)
    expect(response.body).toMatchObject({
      status: 'splitting',
      heading: 'INT. ROOFTOP RESTAURANT — EVENING',
    })

    await current.board.whenIdle()
    const state = (await request(current.app).get('/api/state')).body as BoardState
    expect(state.scenes[0]).toMatchObject({ status: 'ready', split: null, failure: null })
    expect(state.shots.length).toBeGreaterThan(5)
    expect(state.characters.map((character) => character.id)).toEqual(['maya', 'claire'])
  })

  it('shows the producer what is wrong when the LLM never gets it right', async () => {
    const llmClient = createMockLlmClient({
      characters: () => SAMPLE_CHARACTERS,
      scenario: 'always_invalid',
      sleep: async () => {},
    })
    const { state } = await boardWithReadyScene({ llmClient })
    const scene = state().scenes[0]!
    expect(scene.status).toBe('failed')
    expect(scene.failure?.kind).toBe('validation')
    expect(scene.failure?.issues.length).toBeGreaterThan(0)
    expect(scene.llmAttempts).toHaveLength(3)
    expect(state().shots).toHaveLength(0)
  })

  it('lets a failed scene be split again with corrected text, but not a ready one', async () => {
    const llmClient = createMockLlmClient({
      characters: () => SAMPLE_CHARACTERS,
      scenario: 'always_invalid',
      sleep: async () => {},
    })
    const { app, board, sceneId } = await boardWithReadyScene({ llmClient })

    const retry = await request(app)
      .post(`/api/scenes/${sceneId}/split`)
      .send({ text: `${SAMPLE_SCENE_TEXT}\n` })
    expect(retry.status).toBe(202)
    expect(retry.body.status).toBe('splitting')
    await board.whenIdle()

    const valid = await boardWithReadyScene()
    const refused = await request(valid.app).post(`/api/scenes/${valid.sceneId}/split`).send({})
    expect(refused.status).toBe(409)
  })

  it('rejects a too short scene with a readable message', async () => {
    current = await createTestBoard()
    const response = await request(current.app).post('/api/scenes').send({ text: 'Too short' })
    expect(response.status).toBe(400)
    expect(response.body.error.message).toContain('закороткий')
  })

  it('refuses an edit whose line does not fit, with the same text as the editor', async () => {
    const { app, state } = await boardWithReadyScene()
    const shot = shotsOf(state()).find((candidate) => candidate.line)!

    const response = await request(app)
      .patch(`/api/shots/${shot.id}`)
      .send({ duration: 2, line: { speaker: 'maya', text: 'one two three four five six' } })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('validation')
    expect(response.body.error.message).toBe(
      `Кадр ${shot.number}: репліка Maya — 6 слів, а в 2 с вміщується 5.`,
    )
    expect(response.body.error.issues[0].code).toBe('line_too_long')
  })

  it('saves a valid edit of the action and the line', async () => {
    const { app, state } = await boardWithReadyScene()
    const shot = shotsOf(state())[0]!

    const response = await request(app)
      .patch(`/api/shots/${shot.id}`)
      .send({
        action: 'Maya waits, nervous.',
        duration: 3,
        line: { speaker: 'maya', text: 'Come on.' },
      })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      action: 'Maya waits, nervous.',
      duration: 3,
      line: { text: 'Come on.' },
    })
    expect(response.body.editedAt).not.toBeNull()
  })

  it('saves the framing, the setting and the visual notes, and they reach the next take', async () => {
    const { app, state } = await boardWithReadyScene()
    const shot = shotsOf(state())[0]!

    const response = await request(app).patch(`/api/shots/${shot.id}`).send({
      shotSize: 'close',
      setting: ' empty restaurant, late night, dim light ',
      visualNotes: "Maya wears Claire's grey jacket",
    })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      shotSize: 'close',
      setting: 'empty restaurant, late night, dim light',
      visualNotes: "Maya wears Claire's grey jacket",
    })
    const take = await request(app).post(`/api/shots/${shot.id}/takes`)
    const prompt = state().takes.find((candidate) => candidate.id === take.body.id)!.prompt
    expect(prompt).toContain('Close-up')
    expect(prompt).toContain('Setting: empty restaurant, late night, dim light.')
    expect(prompt).toContain("Note: Maya wears Claire's grey jacket")
  })

  it('answers 400 to an empty setting', async () => {
    const { app, state } = await boardWithReadyScene()
    const shot = shotsOf(state())[0]!

    const response = await request(app).patch(`/api/shots/${shot.id}`).send({ setting: ' ' })

    expect(response.status).toBe(400)
    expect(response.body.error.message).toContain('Опишіть місце, час і світло')
  })

  it('"Згенерувати всі" queues one take per shot, 3 at a time', async () => {
    const { app, sceneId, state } = await boardWithReadyScene()
    const response = await request(app)
      .post(`/api/scenes/${sceneId}/generate`)
      .send({ shotStatus: 'idle' })

    expect(response.body.queuedTakeCount).toBe(state().shots.length)
    const takes = state().takes
    expect(takes.filter((take) => take.status === 'generating')).toHaveLength(3)
    expect(takes.filter((take) => take.status === 'queued')).toHaveLength(state().shots.length - 3)
    expect(state().queue.runningTakeIds).toHaveLength(3)
  })

  it('adds a new take on regenerate and keeps the old one', async () => {
    const { app, generator, state } = await boardWithReadyScene()
    const shot = shotsOf(state())[0]!

    const first = await request(app).post(`/api/shots/${shot.id}/takes`)
    generator.fail(first.body.id)
    await flushPromises()
    const second = await request(app).post(`/api/shots/${shot.id}/takes`)

    expect(second.status).toBe(201)
    const takes = state().takes.filter((take) => take.shotId === shot.id)
    expect(takes.map((take) => [take.number, take.status])).toEqual([
      [1, 'error'],
      [2, 'generating'],
    ])
    expect(takes[0]!.error).toBe('Модель не відповіла вчасно')
  })

  it('answers 409 to a third take in work and to an edit of a generating shot', async () => {
    const { app, state } = await boardWithReadyScene()
    const shot = shotsOf(state())[0]!
    await request(app).post(`/api/shots/${shot.id}/takes`)
    await request(app).post(`/api/shots/${shot.id}/takes`)

    const third = await request(app).post(`/api/shots/${shot.id}/takes`)
    expect(third.status).toBe(409)
    expect(third.body.error.message).toBe(TAKE_LIMIT_MESSAGE)

    const edit = await request(app).patch(`/api/shots/${shot.id}`).send({ duration: 6 })
    expect(edit.status).toBe(409)
    expect(edit.body.error.message).toBe(SHOT_LOCKED_MESSAGE)
    expect(state().shots.find((candidate) => candidate.id === shot.id)!.duration).toBe(
      shot.duration,
    )
  })

  it('"Перезапустити впалі" retries only shots without a usable take', async () => {
    const { app, sceneId, generator, state } = await boardWithReadyScene()
    const [first, second] = shotsOf(state())
    const takeA = (await request(app).post(`/api/shots/${first!.id}/takes`)).body
    const takeB = (await request(app).post(`/api/shots/${second!.id}/takes`)).body
    generator.fail(takeA.id)
    generator.succeed(takeB.id)
    await flushPromises()

    const response = await request(app)
      .post(`/api/scenes/${sceneId}/generate`)
      .send({ shotStatus: 'error' })
    expect(response.body.queuedTakeCount).toBe(1)
    expect(state().takes.filter((take) => take.shotId === first!.id)).toHaveLength(2)
  })

  it('puts only a finished take into the cut', async () => {
    const { app, generator, state } = await boardWithReadyScene()
    const shot = shotsOf(state())[0]!
    const take = (await request(app).post(`/api/shots/${shot.id}/takes`)).body

    const tooEarly = await request(app).put(`/api/shots/${shot.id}/pick`).send({ takeId: take.id })
    expect(tooEarly.status).toBe(409)
    expect(tooEarly.body.error.message).toContain('лише готовий дубль')

    generator.succeed(take.id)
    await flushPromises()
    const picked = await request(app).put(`/api/shots/${shot.id}/pick`).send({ takeId: take.id })
    expect(picked.status).toBe(200)
    expect(picked.body.pickedTakeId).toBe(take.id)

    const removed = await request(app).put(`/api/shots/${shot.id}/pick`).send({ takeId: null })
    expect(removed.body.pickedTakeId).toBeNull()
  })

  it('refuses to pick a take of another shot', async () => {
    const { app, state } = await boardWithReadyScene()
    const [first, second] = shotsOf(state())
    const take = (await request(app).post(`/api/shots/${second!.id}/takes`)).body
    const response = await request(app)
      .put(`/api/shots/${first!.id}/pick`)
      .send({ takeId: take.id })
    expect(response.status).toBe(404)
  })

  it('deletes a scene with its shots and takes, and drops its queued takes', async () => {
    const { app, sceneId, generator, state } = await boardWithReadyScene()
    await request(app).post(`/api/scenes/${sceneId}/generate`).send({ shotStatus: 'idle' })
    const running = [...state().queue.runningTakeIds]

    const response = await request(app).delete(`/api/scenes/${sceneId}`)

    expect(response.status).toBe(204)
    expect(state()).toMatchObject({ scenes: [], shots: [], takes: [] })
    expect(state().queue.queuedTakeIds).toEqual([])
    // A take that was already generating finishes into nothing.
    generator.succeed(running[0]!)
    await flushPromises()
    expect(state().takes).toEqual([])
    expect(state().queue.runningTakeIds).toHaveLength(2)

    const again = await request(app).delete(`/api/scenes/${sceneId}`)
    expect(again.status).toBe(404)
  })

  it('stops a split quietly when its scene is deleted midway', async () => {
    let answer: (text: string) => void = () => {}
    const llmClient = { complete: () => new Promise<string>((resolve) => (answer = resolve)) }
    current = await createTestBoard({ llmClient })
    const created = await request(current.app).post('/api/scenes').send({ text: SAMPLE_SCENE_TEXT })
    await flushPromises()

    await request(current.app).delete(`/api/scenes/${created.body.id}`).expect(204)
    answer('{"shots": []}')
    await current.board.whenIdle()

    expect(current.board.getState().scenes).toEqual([])
  })

  it('returns readable errors for unknown ids and malformed bodies', async () => {
    current = await createTestBoard()
    const missing = await request(current.app).post('/api/shots/nope/takes')
    expect(missing.status).toBe(404)
    expect(missing.body.error.message).toBe('Такого кадру немає.')

    const malformed = await request(current.app)
      .post('/api/scenes')
      .set('Content-Type', 'application/json')
      .send('{"text": ')
    expect(malformed.status).toBe(400)
    expect(malformed.body.error.code).toBe('invalid_request')
  })

  it('adds a character with an id made from the name and seeds the cast only once', async () => {
    current = await createTestBoard()
    const response = await request(current.app)
      .post('/api/characters')
      .send({ name: '  Old Tom ', look: '70, grey beard', outfit: 'tweed coat' })

    expect(response.status).toBe(201)
    expect(response.body).toEqual({
      id: 'old-tom',
      name: 'Old Tom',
      look: '70, grey beard',
      outfit: 'tweed coat',
    })
    await current.store.flush()
    const reopened = await createTestBoard({ directory: current.directory })
    expect(reopened.board.getState().characters.map((character) => character.id)).toEqual([
      'maya',
      'claire',
      'old-tom',
    ])
  })

  it('edits a character: same id, new look in the next take prompt', async () => {
    const { app, state, generator } = await boardWithReadyScene()
    const mayaShot = shotsOf(state()).find((shot) => shot.characters.includes('maya'))!

    const response = await request(app)
      .patch('/api/characters/maya')
      .send({ name: 'Mia', outfit: 'black leather jacket' })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ id: 'maya', name: 'Mia', outfit: 'black leather jacket' })

    await request(app).post(`/api/shots/${mayaShot.id}/takes`)
    await flushPromises()
    const take = state().takes.find((candidate) => candidate.shotId === mayaShot.id)!
    expect(take.prompt).toContain('Mia: 28, long dark wavy hair')
    expect(take.prompt).toContain('wearing black leather jacket')
    generator.succeed(take.id)
  })

  it('refuses a duplicate name, an empty field and an unknown character', async () => {
    current = await createTestBoard()
    const duplicate = await request(current.app)
      .post('/api/characters')
      .send({ name: 'MAYA', look: 'x', outfit: 'y' })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.message).toContain('«MAYA» уже є')

    const renameIntoOther = await request(current.app)
      .patch('/api/characters/claire')
      .send({ name: 'maya' })
    expect(renameIntoOther.status).toBe(409)

    const keepOwnName = await request(current.app)
      .patch('/api/characters/maya')
      .send({ name: 'Maya', look: '29, long dark wavy hair' })
    expect(keepOwnName.status).toBe(200)

    const empty = await request(current.app)
      .post('/api/characters')
      .send({ name: 'Tom', look: '  ', outfit: 'coat' })
    expect(empty.status).toBe(400)
    expect(empty.body.error.message).toBe('Опишіть зовнішність: вік, волосся, очі.')

    const unknown = await request(current.app).patch('/api/characters/nobody').send({ name: 'X' })
    expect(unknown.status).toBe(404)
  })

  it('deletes a character no shot uses and keeps one a scene still needs', async () => {
    const { app, state } = await boardWithReadyScene()
    await request(app)
      .post('/api/characters')
      .send({ name: 'Daniel', look: '35, short black hair', outfit: 'navy coat' })

    await request(app).delete('/api/characters/daniel').expect(204)
    expect(state().characters.map((character) => character.id)).toEqual(['maya', 'claire'])

    const used = await request(app).delete('/api/characters/maya')
    expect(used.status).toBe(409)
    expect(used.body.error.message).toBe(
      'Maya є в одній сцені. Щоб видалити, спершу закрийте її вкладку.',
    )
    expect(state().characters.map((character) => character.id)).toEqual(['maya', 'claire'])

    const unknown = await request(app).delete('/api/characters/nobody')
    expect(unknown.status).toBe(404)
  })

  it('does not delete a character while Gemini splits a scene', async () => {
    const llmClient = { complete: () => new Promise<string>(() => {}) }
    current = await createTestBoard({ llmClient })
    await request(current.app).post('/api/scenes').send({ text: SAMPLE_SCENE_TEXT })

    const response = await request(current.app).delete('/api/characters/claire')
    expect(response.status).toBe(409)
    expect(response.body.error.message).toBe(CHARACTER_DELETE_DURING_SPLIT_MESSAGE)
  })
})
