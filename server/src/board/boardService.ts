import { nanoid } from 'nanoid'
import {
  type BoardState,
  type Character,
  type CreateCharacterRequest,
  type EditCharacterRequest,
  type EditShotRequest,
  type GenerateTakesRequest,
  type Scene,
  type Shot,
  type SceneSplit,
  type Take,
  ACTIVE_TAKES_PER_SHOT_MAX,
  CHARACTERS_FULL_MESSAGE,
  CHARACTERS_MAX_COUNT,
  SHOT_LOCKED_MESSAGE,
  TAKE_LIMIT_MESSAGE,
  buildImagePrompt,
  characterDeleteBlocker,
  countActiveTakes,
  deriveShotStatus,
  duplicateCharacterName,
  duplicateCharacterNameMessage,
  groupTakesByShot,
  isTakeActive,
  issueToUserText,
  shotsOfScene,
  validateShotContent,
} from '@storyboard/shared'
import type { ImageGenerator } from '../generation/fakeImageGenerator.ts'
import { GenerationQueue } from '../generation/generationQueue.ts'
import type { LlmClient } from '../llm/llmClient.ts'
import { splitScene } from '../llm/splitScene.ts'
import type { JsonStore } from '../storage/jsonStore.ts'
import { BoardError } from './boardError.ts'
import { BoardEvents } from './boardEvents.ts'

export interface BoardServiceOptions {
  store: JsonStore
  /** Written to the store when it has no characters yet (first start). */
  seedCharacters: readonly Character[]
  llmClient: LlmClient
  generateImage: ImageGenerator
  generationConcurrency: number
  events?: BoardEvents
  now?: () => Date
  createId?: () => string
  /** Passed through to splitScene (tests make the provider retry instant). */
  splitSleep?: (milliseconds: number) => Promise<void>
}

/**
 * All board business rules. HTTP routes only parse requests and call these methods; every
 * change is persisted through the store and announced as an event for live clients.
 */
export class BoardService {
  readonly events: BoardEvents
  private readonly store: JsonStore
  private readonly llmClient: LlmClient
  private readonly queue: GenerationQueue
  private readonly now: () => Date
  private readonly createId: () => string
  private readonly splitSleep: BoardServiceOptions['splitSleep']
  private readonly runningSplits = new Set<Promise<void>>()

  constructor(options: BoardServiceOptions) {
    this.store = options.store
    if (this.store.read().characters.length === 0) {
      this.store.update((data) => {
        data.characters = [...options.seedCharacters]
      })
    }
    this.llmClient = options.llmClient
    this.events = options.events ?? new BoardEvents()
    this.now = options.now ?? (() => new Date())
    this.createId = options.createId ?? (() => nanoid(10))
    this.splitSleep = options.splitSleep
    this.queue = new GenerationQueue({
      concurrency: options.generationConcurrency,
      generate: options.generateImage,
      hooks: {
        onStart: (takeId) => this.startTake(takeId),
        onDone: (takeId, imageUrl) =>
          this.finishTake(takeId, { status: 'done', imageUrl, error: null }),
        onError: (takeId, reason) =>
          this.finishTake(takeId, { status: 'error', imageUrl: null, error: reason }),
        onChange: (queue) => this.events.publish({ type: 'queue', queue }),
      },
    })
  }

  getState(): BoardState {
    const data = this.store.read()
    return {
      characters: data.characters,
      scenes: data.scenes,
      shots: data.shots,
      takes: data.takes,
      queue: this.queue.snapshot(),
    }
  }

  /**
   * After a restart: interrupted generations go back to the queue (they start over), queued
   * takes are re-enqueued in their original order, and interrupted splits become failures
   * the producer can retry.
   */
  recover(): void {
    const toEnqueue = this.store.update((data) => {
      for (const take of data.takes) {
        if (take.status === 'generating') {
          take.status = 'queued'
          take.startedAt = null
          take.prompt = null
        }
      }
      for (const scene of data.scenes) {
        if (scene.status === 'splitting') {
          markInterrupted(
            scene,
            'Сервер перезапустився, поки Gemini розбивав сцену. Спробуйте ще раз.',
          )
        }
      }
      return data.takes
        .filter((take) => take.status === 'queued')
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
        .map((take) => take.id)
    })
    this.queue.enqueue(...toEnqueue)
  }

  createScene(text: string): Scene {
    const timestamp = this.timestamp()
    const scene: Scene = {
      id: this.createId(),
      heading: sceneHeading(text),
      text: text.trim(),
      status: 'splitting',
      split: firstSplitProgress(timestamp),
      failure: null,
      llmAttempts: [],
      createdAt: timestamp,
    }
    this.store.update((data) => data.scenes.push(scene))
    this.events.publish({ type: 'scene', scene })
    this.startSplit(scene.id)
    return scene
  }

  /** Only a failed scene can be split again; optionally with corrected text. */
  retrySplit(sceneId: string, text?: string): Scene {
    const scene = this.updateScene(sceneId, (target, timestamp) => {
      if (target.status !== 'failed') {
        throw new BoardError('conflict', 'Сцену вже розбито або розбиття ще триває.')
      }
      if (text !== undefined) {
        target.text = text.trim()
        target.heading = sceneHeading(text)
      }
      target.status = 'splitting'
      target.split = firstSplitProgress(timestamp)
      target.failure = null
      target.llmAttempts = []
    })
    this.startSplit(scene.id)
    return scene
  }

  editShot(shotId: string, changes: EditShotRequest): Shot {
    const shot = this.store.update((data) => {
      const target = this.requireShot(data.shots, shotId)
      if (data.takes.some((take) => take.shotId === shotId && isTakeActive(take)))
        throw new BoardError('conflict', SHOT_LOCKED_MESSAGE)
      const next = {
        duration: changes.duration ?? target.duration,
        characters: target.characters,
        line: changes.line === undefined ? target.line : changes.line,
      }
      const issues = validateShotContent(next, this.characters, target.number)
      if (issues.length > 0) {
        throw new BoardError(
          'validation',
          issues.map((issue) => issueToUserText(issue, this.characters)).join(' '),
          issues,
        )
      }
      if (changes.action !== undefined) target.action = changes.action
      if (changes.shotSize !== undefined) target.shotSize = changes.shotSize
      if (changes.setting !== undefined) target.setting = changes.setting
      if (changes.visualNotes !== undefined) target.visualNotes = changes.visualNotes
      target.duration = next.duration
      target.line = next.line
      target.editedAt = this.timestamp()
      return target
    })
    this.events.publish({ type: 'shot', shot })
    return shot
  }

  /** "Ще дубль": a new take joins the queue; older takes stay. At most two in work per shot. */
  addTake(shotId: string): Take {
    const take = this.store.update((data) => {
      const shot = this.requireShot(data.shots, shotId)
      this.requireReadyScene(data.scenes, shot.sceneId)
      const takes = data.takes.filter((candidate) => candidate.shotId === shot.id)
      if (countActiveTakes(takes) >= ACTIVE_TAKES_PER_SHOT_MAX)
        throw new BoardError('conflict', TAKE_LIMIT_MESSAGE)
      return this.createTake(data.takes, shot.id, takes.length)
    })
    this.events.publish({ type: 'take', take })
    this.queue.enqueue(take.id)
    return take
  }

  /**
   * "Згенерувати всі" (idle shots) or "Перезапустити впалі" (error shots): one new take each.
   * Neither status has a take in work, so the per-shot limit always holds here.
   */
  generateTakes(sceneId: string, shotStatus: GenerateTakesRequest['shotStatus']): Take[] {
    const created = this.store.update((data) => {
      this.requireReadyScene(data.scenes, sceneId)
      const takesByShot = groupTakesByShot(data.takes)
      return shotsOfScene(data.shots, sceneId)
        .filter((shot) => deriveShotStatus(takesByShot.get(shot.id) ?? []) === shotStatus)
        .map((shot) => this.createTake(data.takes, shot.id, takesByShot.get(shot.id)?.length ?? 0))
    })
    for (const take of created) this.events.publish({ type: 'take', take })
    this.queue.enqueue(...created.map((take) => take.id))
    return created
  }

  /** "Підтвердити" (takeId) or "Прибрати зі сцени" (null). Only a finished take of this shot. */
  pickTake(shotId: string, takeId: string | null): Shot {
    const shot = this.store.update((data) => {
      const target = this.requireShot(data.shots, shotId)
      if (takeId !== null) {
        const take = data.takes.find((candidate) => candidate.id === takeId)
        if (!take || take.shotId !== shotId)
          throw new BoardError('not_found', 'Такого дубля в цьому кадрі немає.')
        if (take.status !== 'done')
          throw new BoardError('conflict', 'Підтвердити можна лише готовий дубль.')
      }
      target.pickedTakeId = takeId
      return target
    })
    this.events.publish({ type: 'shot', shot })
    return shot
  }

  /** The id is made from the name once ("Old Tom" → "old-tom") and never changes. */
  createCharacter(fields: CreateCharacterRequest): Character {
    const character = this.store.update((data) => {
      if (data.characters.length >= CHARACTERS_MAX_COUNT) {
        throw new BoardError('conflict', CHARACTERS_FULL_MESSAGE)
      }
      requireUniqueName(data.characters, fields.name)
      const created: Character = { id: characterId(fields.name, data.characters), ...fields }
      // A new array: a split already running keeps the list it started with.
      data.characters = [...data.characters, created]
      return created
    })
    this.events.publish({ type: 'character', character })
    return character
  }

  /**
   * Shots keep pointing at the same id, so a renamed character is renamed on every card.
   * The new look and outfit go into takes that start from now on.
   */
  editCharacter(characterId: string, changes: EditCharacterRequest): Character {
    const character = this.store.update((data) => {
      const target = data.characters.find((candidate) => candidate.id === characterId)
      if (!target) throw new BoardError('not_found', 'Такого персонажа немає.')
      if (changes.name !== undefined) requireUniqueName(data.characters, changes.name, target.id)
      const edited: Character = {
        ...target,
        name: changes.name ?? target.name,
        look: changes.look ?? target.look,
        outfit: changes.outfit ?? target.outfit,
      }
      data.characters = data.characters.map((candidate) =>
        candidate.id === characterId ? edited : candidate,
      )
      return edited
    })
    this.events.publish({ type: 'character', character })
    return character
  }

  /** Only a character no shot uses, and not while Gemini splits a scene with the current cast. */
  deleteCharacter(characterId: string): void {
    this.store.update((data) => {
      const target = data.characters.find((candidate) => candidate.id === characterId)
      if (!target) throw new BoardError('not_found', 'Такого персонажа немає.')
      const blocker = characterDeleteBlocker(target, data.scenes, data.shots)
      if (blocker) throw new BoardError('conflict', blocker)
      data.characters = data.characters.filter((candidate) => candidate.id !== characterId)
    })
    this.events.publish({ type: 'characterDeleted', characterId })
  }

  /**
   * Closing a scene tab deletes the scene with its shots and takes. Queued takes leave the queue;
   * a take already generating finishes into nothing, and a running split stops at its next step.
   */
  deleteScene(sceneId: string): void {
    const removedTakeIds = this.store.update((data) => {
      this.requireScene(data.scenes, sceneId)
      const shotIds = new Set(shotsOfScene(data.shots, sceneId).map((shot) => shot.id))
      const removed = data.takes.filter((take) => shotIds.has(take.shotId)).map((take) => take.id)
      data.scenes = data.scenes.filter((scene) => scene.id !== sceneId)
      data.shots = data.shots.filter((shot) => !shotIds.has(shot.id))
      data.takes = data.takes.filter((take) => !shotIds.has(take.shotId))
      return removed
    })
    this.queue.remove(...removedTakeIds)
    this.events.publish({ type: 'sceneDeleted', sceneId })
  }

  /** Resolves when no split and no generation is running (tests, graceful shutdown). */
  async whenIdle(): Promise<void> {
    while (this.runningSplits.size > 0) await Promise.all(this.runningSplits)
    await this.queue.whenIdle()
  }

  private startSplit(sceneId: string): void {
    const run = this.runSplit(sceneId)
      .catch((error) => {
        // Deleted mid-split: the next progress update finds no scene, which ends the split.
        if (!this.store.read().scenes.some((scene) => scene.id === sceneId)) return
        console.error(`Split of scene ${sceneId} crashed`, error)
        this.markSplitCrashed(sceneId)
      })
      .finally(() => this.runningSplits.delete(run))
    this.runningSplits.add(run)
  }

  /** A bug must not leave the scene splitting forever: it becomes a failure that can be retried. */
  private markSplitCrashed(sceneId: string): void {
    try {
      this.updateScene(sceneId, (target) =>
        markInterrupted(target, 'Розбиття перервала внутрішня помилка сервера. Спробуйте ще раз.'),
      )
    } catch (error) {
      console.error(`Could not mark the split of scene ${sceneId} as failed`, error)
    }
  }

  private async runSplit(sceneId: string): Promise<void> {
    const sceneText = this.requireScene(this.store.read().scenes, sceneId).text
    const result = await splitScene({
      sceneText,
      characters: this.characters,
      llmClient: this.llmClient,
      sleep: this.splitSleep,
      onAttempt: (attempt) =>
        this.updateScene(sceneId, (target) => {
          target.llmAttempts = [...target.llmAttempts, attempt]
        }),
      onProgress: (split) =>
        this.updateScene(sceneId, (target, timestamp) => {
          target.split = { ...split, startedAt: target.split?.startedAt ?? timestamp }
        }),
    })

    const { scene, shots } = this.store.update((data) => {
      const target = this.requireScene(data.scenes, sceneId)
      target.split = null
      target.llmAttempts = result.attempts
      if (!result.ok) {
        target.status = 'failed'
        target.failure = result.failure
        return { scene: target, shots: [] }
      }
      const created: Shot[] = result.shots.map((shot) => ({
        ...shot,
        id: this.createId(),
        sceneId,
        pickedTakeId: null,
        editedAt: null,
      }))
      data.shots.push(...created)
      target.status = 'ready'
      target.failure = null
      return { scene: target, shots: created }
    })
    for (const shot of shots) this.events.publish({ type: 'shot', shot })
    this.events.publish({ type: 'scene', scene })
  }

  /** `existingCount` saves a scan when the caller already grouped the takes. */
  private createTake(
    takes: Take[],
    shotId: string,
    existingCount = takes.filter((candidate) => candidate.shotId === shotId).length,
  ): Take {
    const take: Take = {
      id: this.createId(),
      shotId,
      number: existingCount + 1,
      status: 'queued',
      prompt: null,
      imageUrl: null,
      error: null,
      createdAt: this.timestamp(),
      startedAt: null,
    }
    takes.push(take)
    return take
  }

  /** Queue hook: the prompt is built from the shot as it is right now. */
  private startTake(takeId: string): string | null {
    const take = this.store.update((data) => {
      const target = data.takes.find((candidate) => candidate.id === takeId)
      const shot = target && data.shots.find((candidate) => candidate.id === target.shotId)
      if (!target || !shot || target.status !== 'queued') return null
      target.status = 'generating'
      target.prompt = buildImagePrompt(shot, this.characters)
      target.startedAt = this.timestamp()
      return target
    })
    if (!take) return null
    this.events.publish({ type: 'take', take })
    return take.prompt
  }

  private finishTake(takeId: string, result: Pick<Take, 'status' | 'imageUrl' | 'error'>): void {
    const take = this.store.update((data) => {
      const target = data.takes.find((candidate) => candidate.id === takeId)
      if (!target) return null
      Object.assign(target, result)
      return target
    })
    if (take) this.events.publish({ type: 'take', take })
  }

  private get characters(): readonly Character[] {
    return this.store.read().characters
  }

  private requireScene(scenes: readonly Scene[], sceneId: string): Scene {
    const scene = scenes.find((candidate) => candidate.id === sceneId)
    if (!scene) throw new BoardError('not_found', 'Такої сцени немає.')
    return scene
  }

  private requireReadyScene(scenes: readonly Scene[], sceneId: string): Scene {
    const scene = this.requireScene(scenes, sceneId)
    if (scene.status !== 'ready') throw new BoardError('conflict', 'Сцену ще не розбито на кадри.')
    return scene
  }

  /** Change one scene, persist and announce it. */
  private updateScene(sceneId: string, change: (scene: Scene, timestamp: string) => void): Scene {
    const timestamp = this.timestamp()
    const scene = this.store.update((data) => {
      const target = this.requireScene(data.scenes, sceneId)
      change(target, timestamp)
      return target
    })
    this.events.publish({ type: 'scene', scene })
    return scene
  }

  private requireShot(shots: readonly Shot[], shotId: string): Shot {
    const shot = shots.find((candidate) => candidate.id === shotId)
    if (!shot) throw new BoardError('not_found', 'Такого кадру немає.')
    return shot
  }

  private timestamp(): string {
    return this.now().toISOString()
  }
}

function requireUniqueName(
  characters: readonly Character[],
  name: string,
  exceptId?: string,
): void {
  if (duplicateCharacterName(characters, name, exceptId)) {
    throw new BoardError('conflict', duplicateCharacterNameMessage(name))
  }
}

/** Latin slug of the name, unique among the existing ids: "Old Tom" → "old-tom", "Мая" → "character". */
export function characterId(name: string, characters: readonly Character[]): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'character'
  let id = base
  for (let suffix = 2; characters.some((character) => character.id === id); suffix += 1) {
    id = `${base}-${suffix}`
  }
  return id
}

function firstSplitProgress(timestamp: string): SceneSplit {
  return { attemptNumber: 1, phase: 'calling', previousAttemptIssueCount: 0, startedAt: timestamp }
}

/** A split that will never finish (restart, crash) becomes a failure the producer can retry. */
function markInterrupted(scene: Scene, message: string): void {
  scene.status = 'failed'
  scene.split = null
  scene.failure = { kind: 'interrupted', message, issues: [] }
}

/** First non-empty line, e.g. "INT. ROOFTOP RESTAURANT — EVENING". */
export function sceneHeading(text: string): string {
  const firstLine =
    text
      .split(/\r?\n/)
      .find((line) => line.trim() !== '')
      ?.trim() ?? 'Сцена'
  return firstLine.length > 80 ? `${firstLine.slice(0, 79)}…` : firstLine
}
