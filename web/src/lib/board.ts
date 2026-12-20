import {
  type BoardState,
  type Character,
  type QueueSnapshot,
  type Scene,
  type Shot,
  type ShotStatus,
  type Take,
  buildImagePrompt,
  deriveShotStatus,
  groupTakesByShot,
  shotsOfScene,
} from '@storyboard/shared'

export interface ShotView {
  shot: Shot
  takes: Take[]
  status: ShotStatus
  pickedTake: Take | null
}

export interface SceneView {
  scene: Scene
  shots: ShotView[]
  progress: SceneProgress
  /** Ready shots that still need a take picked ("чекають вибору дубля"). */
  awaitingPickCount: number
  allPicked: boolean
}

/**
 * Last view built for each shot object. Events replace only the entities they change, so a
 * shot whose object and takes are the same keeps its old view, and memoized cards skip
 * re-rendering when another shot changes.
 */
const shotViewCache = new WeakMap<Shot, ShotView>()

function shotViewFor(shot: Shot, unsortedTakes: Take[]): ShotView {
  const takes = unsortedTakes.sort((left, right) => left.number - right.number)
  const cached = shotViewCache.get(shot)
  if (
    cached &&
    cached.takes.length === takes.length &&
    cached.takes.every((take, index) => take === takes[index])
  ) {
    return cached
  }
  const view: ShotView = {
    shot,
    takes,
    status: deriveShotStatus(takes),
    pickedTake: takes.find((take) => take.id === shot.pickedTakeId) ?? null,
  }
  shotViewCache.set(shot, view)
  return view
}

export function buildSceneView(state: BoardState, sceneId: string): SceneView | null {
  const scene = state.scenes.find((candidate) => candidate.id === sceneId)
  if (!scene) return null
  const takesByShot = groupTakesByShot(state.takes)
  const shotViews = shotsOfScene(state.shots, sceneId).map((shot) =>
    shotViewFor(shot, takesByShot.get(shot.id) ?? []),
  )
  const progress = computeSceneProgress(shotViews)
  return {
    scene,
    shots: shotViews,
    progress,
    awaitingPickCount: shotViews.filter((view) => view.status === 'ready' && !view.pickedTake)
      .length,
    allPicked: shotViews.length > 0 && progress.pickedShots === shotViews.length,
  }
}

/** The line is heard but its speaker is not in the shot ("за кадром"). */
export function isSpeakerOffScreen(shot: Pick<Shot, 'characters' | 'line'>): boolean {
  return shot.line !== null && !shot.characters.includes(shot.line.speaker)
}

/**
 * Which take the card shows when the producer has not clicked a thumbnail: a take that is
 * still in progress (so "Ще дубль" is visible right away), else the picked one, else the newest.
 */
export function defaultTakeId(takes: readonly Take[], pickedTakeId: string | null): string | null {
  const inProgress = [...takes]
    .reverse()
    .find((take) => take.status === 'queued' || take.status === 'generating')
  if (inProgress) return inProgress.id
  if (pickedTakeId && takes.some((take) => take.id === pickedTakeId)) return pickedTakeId
  return takes.at(-1)?.id ?? null
}

/** 1-based place in the generation queue, or null when the take is not waiting. */
export function queuePosition(queue: QueueSnapshot, takeId: string): number | null {
  const index = queue.queuedTakeIds.indexOf(takeId)
  return index === -1 ? null : index + 1
}

/** True when the shot was edited after the take was generated (its prompt no longer matches). */
export function isTakeOutdated(take: Take, shot: Shot, characters: readonly Character[]): boolean {
  return take.prompt !== null && take.prompt !== buildImagePrompt(shot, characters)
}

/** Scenes newest first, for the "/" redirect. */
export function scenesNewestFirst(scenes: readonly Scene[]): Scene[] {
  return [...scenes].sort((left, right) => right.createdAt.localeCompare(left.createdAt))
}

/**
 * What a scene tab says at a glance: the scene is being split, its split failed, takes are
 * being generated, a take failed, every shot is in the cut, or it waits for the producer.
 */
export type SceneTabState = 'splitting' | 'failed' | 'working' | 'error' | 'done' | 'waiting'

export interface SceneTab {
  id: string
  heading: string
  state: SceneTabState
  pickedShots: number
  totalShots: number
}

/** One tab per scene, oldest first: a new scene opens on the right, as in a browser. */
export function buildSceneTabs(state: BoardState): SceneTab[] {
  const takesByShot = groupTakesByShot(state.takes)
  return [...state.scenes]
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .map((scene) => {
      const shots = shotsOfScene(state.shots, scene.id).map((shot) => ({
        shot,
        status: deriveShotStatus(takesByShot.get(shot.id) ?? []),
      }))
      const progress = computeSceneProgress(shots)
      const counts = progress.statusCounts
      const tabState: SceneTabState =
        scene.status !== 'ready'
          ? scene.status
          : counts.generating + counts.queued > 0
            ? 'working'
            : counts.error > 0
              ? 'error'
              : progress.totalShots > 0 && progress.pickedShots === progress.totalShots
                ? 'done'
                : 'waiting'
      return {
        id: scene.id,
        heading: scene.heading,
        state: tabState,
        pickedShots: progress.pickedShots,
        totalShots: progress.totalShots,
      }
    })
}

/** Where to go after closing a tab, as a browser does: the tab to its right, else to its left. */
export function tabAfterClosing(tabs: readonly SceneTab[], closingId: string): string | null {
  const index = tabs.findIndex((tab) => tab.id === closingId)
  if (index === -1) return null
  return (tabs[index + 1] ?? tabs[index - 1])?.id ?? null
}

/** Tabs change on every take event; this keeps the previous array while nothing visible differs. */
export function sameSceneTabs(left: readonly SceneTab[], right: readonly SceneTab[]): boolean {
  return (
    left.length === right.length &&
    left.every((tab, index) => {
      const other = right[index]!
      return (
        tab.id === other.id &&
        tab.heading === other.heading &&
        tab.state === other.state &&
        tab.pickedShots === other.pickedShots &&
        tab.totalShots === other.totalShots
      )
    })
  )
}

/** Stable swatch colour per character (mockup: Maya red, Claire grey). */
const SWATCHES = ['#b3122a', '#757b84', '#2f7d5b', '#b7791f', '#6b46c1', '#2b6cb0']
export function characterSwatch(characters: readonly Character[], characterId: string): string {
  const index = characters.findIndex((character) => character.id === characterId)
  return SWATCHES[(index === -1 ? 0 : index) % SWATCHES.length]!
}

export interface SceneProgress {
  totalShots: number
  pickedShots: number
  durationSeconds: number
  statusCounts: Record<ShotStatus, number>
}

/** Counts for the scene header, from shots whose status is already derived. */
export function computeSceneProgress(
  shots: readonly { shot: Pick<Shot, 'duration' | 'pickedTakeId'>; status: ShotStatus }[],
): SceneProgress {
  const statusCounts: Record<ShotStatus, number> = {
    idle: 0,
    queued: 0,
    generating: 0,
    ready: 0,
    error: 0,
  }
  for (const { status } of shots) statusCounts[status] += 1
  return {
    totalShots: shots.length,
    pickedShots: shots.filter(({ shot }) => shot.pickedTakeId !== null).length,
    durationSeconds: shots.reduce((sum, { shot }) => sum + shot.duration, 0),
    statusCounts,
  }
}
