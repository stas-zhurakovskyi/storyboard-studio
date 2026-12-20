import {
  memo,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  ArrowLeftIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from 'lucide-react'
import { type Character, type Take, characterName, pluralUk } from '@storyboard/shared'
import type { BoardActions } from '@/api/useBoard'
import { errorMessage, useNotices } from '@/components/Notices'
import { PageTitle } from '@/components/PageText'
import { RouteLink } from '@/components/RouteLink'
import { Button, buttonVariants } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { type SceneView, type ShotView, isSpeakerOffScreen } from '@/lib/board'
import { navigate } from '@/lib/router'
import { SHOT_SIZE_LABELS } from '../board/labels'
import { ShotTakes } from './ShotTakes'
import {
  type TimelineSegment,
  buildTimeline,
  formatTimecode,
  progressInSegment,
  segmentIndexAt,
  timelineDuration,
} from '@/lib/timeline'

interface AnimaticViewProps {
  view: SceneView
  characters: Character[]
  actions: Pick<BoardActions, 'addTake' | 'pickTake'>
}

/** What the player says over a previewed take that has no image yet. */
function takePreviewText(take: Take): string {
  if (take.status === 'queued') return 'у черзі на генерацію'
  if (take.status === 'generating') return 'генерується…'
  return `не згенерувався: ${take.error ?? 'невідома помилка'}`
}

const PUSH_IN = 0.04

/** The cut so far: picked takes back to back with exact durations and subtitles. */
export function AnimaticView({ view, characters, actions }: AnimaticViewProps) {
  const { notify, announce } = useNotices()
  const segments = useMemo(
    () => buildTimeline(view.shots.map((shotView) => shotView.shot)),
    [view.shots],
  )
  const total = timelineDuration(segments)
  const [time, setTime] = useState(0)
  const [playRequested, setPlayRequested] = useState(false)
  const reduceMotion = useReducedMotion()
  const preload = usePreloadedImages(view.shots)

  const index = segmentIndexAt(segments, time)
  const segment = segments[index]
  const current = view.shots[index]
  const missingCount = view.progress.totalShots - view.progress.pickedShots
  const atEnd = time >= total && total > 0
  // Playback stops by itself at the end: no effect has to flip the flag back.
  const playing = playRequested && !atEnd

  // A take clicked in the strip is shown in place of the picked one while paused on its shot.
  // Seeking or pressing play drops it: the timeline always shows the cut itself.
  const [preview, setPreview] = useState<{ shotId: string; takeId: string } | null>(null)
  const previewTake =
    !playing && current && preview?.shotId === current.shot.id
      ? (current.takes.find((take) => take.id === preview.takeId) ?? null)
      : null
  const shownPreview =
    previewTake && previewTake.id !== current?.shot.pickedTakeId ? previewTake : null
  const busy =
    (actions.addTake.isPending && actions.addTake.variables === current?.shot.id) ||
    (actions.pickTake.isPending && actions.pickTake.variables?.shotId === current?.shot.id)

  const showTake = (takeId: string) => {
    if (current) setPreview({ shotId: current.shot.id, takeId })
  }
  const pickTake = (shotView: ShotView, takeId: string) =>
    actions.pickTake.mutate(
      { shotId: shotView.shot.id, takeId },
      {
        onSuccess: (shot) => announce(`Кадр ${shot.number}: дубль у сцені`),
        onError: (error) => notify(errorMessage(error)),
      },
    )
  const addTake = (shotView: ShotView) =>
    actions.addTake.mutate(shotView.shot.id, {
      // The new take shows in the player at once, so its progress and result are in view.
      onSuccess: (take) => setPreview({ shotId: shotView.shot.id, takeId: take.id }),
      onError: (error) => notify(errorMessage(error)),
    })

  // Playback clock.
  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const delta = (now - last) / 1000
      last = now
      setTime((previous) => Math.min(total, previous + delta))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, total])

  const togglePlay = () => {
    if (!playing) setPreview(null)
    if (atEnd) setTime(0)
    setPlayRequested(atEnd || !playing)
  }
  const seek = (target: number) => {
    setPreview(null)
    // Leaving the end after playback finished must not resume it.
    if (atEnd) setPlayRequested(false)
    setTime(target)
  }
  const jump = (direction: -1 | 1) => {
    const target = segments[Math.min(segments.length - 1, Math.max(0, index + direction))]
    if (target) seek(target.start)
  }

  // Keyboard: Space plays/pauses, ←/→ jump between shots (except inside form controls and the
  // scrubber), Esc goes back to the board.
  const onShortcut = useEffectEvent((action: 'toggle' | 'back' | -1 | 1) => {
    if (action === 'toggle') togglePlay()
    else if (action === 'back') navigate({ name: 'scene', sceneId: view.scene.id })
    else jump(action)
  })
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Alt+← is the browser's Back; Cmd/Ctrl/Shift combinations belong to the browser too.
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select, [role="slider"]')) return
      if (event.key === ' ' && !target.closest('button, a')) {
        event.preventDefault()
        onShortcut('toggle')
      } else if (event.key === 'Escape') {
        onShortcut('back')
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        onShortcut(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const scale = segment && !reduceMotion ? 1 + PUSH_IN * progressInSegment(segment, time) : 1

  return (
    // Wide screens: the player spans both rows on the left, the header and the shot details stack on
    // the right. Narrow screens: header, player, details, in source order.
    <section className="mx-auto grid max-w-[1240px] gap-x-8 gap-y-6 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,auto)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-y-5 lg:pb-10">
      <header className="flex flex-col items-start gap-4 lg:col-start-2 lg:row-start-1">
        {/* A step back, not one more action: it sits above the title, like a browser's Back. */}
        <RouteLink
          to={{ name: 'scene', sceneId: view.scene.id }}
          aria-keyshortcuts="Escape"
          title="Esc"
          className={buttonVariants({ variant: 'outline', size: 'compact' })}
        >
          <ArrowLeftIcon aria-hidden="true" />
          До генерації
        </RouteLink>
        <div>
          <p className="text-sm text-graphite">Перегляд сцени</p>
          <PageTitle className="text-[clamp(28px,4vw,44px)]">{view.scene.heading}</PageTitle>
        </div>
      </header>
      <div className="mx-auto flex w-[clamp(240px,calc((100dvh-260px)*9/16),420px)] max-w-full flex-col gap-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <div className="relative aspect-[9/16] overflow-hidden rounded-xl bg-black text-white">
          {/* Scaling the whole stack equals scaling the visible image; the stack itself re-renders only on a cut. */}
          <div className="absolute inset-0" style={{ transform: `scale(${scale})` }}>
            <ImageStack shots={view.shots} index={index} />
          </div>
          {shownPreview && (
            <div className="absolute inset-0 bg-black">
              {shownPreview.status === 'done' && shownPreview.imageUrl ? (
                <img
                  src={shownPreview.imageUrl}
                  alt=""
                  width={360}
                  height={640}
                  className="size-full object-cover"
                />
              ) : (
                <div
                  className={`flex size-full flex-col items-center justify-center gap-1 p-6 text-center ${
                    // The player is always black, so only the sweep (no themed fill) marks generation.
                    shownPreview.status === 'generating' ? 'shimmer' : ''
                  }`}
                >
                  <p className="font-slate text-4xl font-semibold tabular">
                    Дубль {shownPreview.number}
                  </p>
                  <p className="text-sm text-white/70">{takePreviewText(shownPreview)}</p>
                </div>
              )}
              <p className="absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold">
                Дубль {shownPreview.number} · поза сценою
              </p>
            </div>
          )}
          {current && !current.pickedTake && !shownPreview && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-6 text-center">
              <p className="font-slate text-4xl font-semibold tabular">
                Кадр {current.shot.number}
              </p>
              <p className="text-sm text-white/70">дубль не обрано</p>
            </div>
          )}
          {current?.shot.line && (
            <p className="absolute inset-x-3 bottom-4 text-center text-[15px] leading-snug [text-shadow:0_1px_3px_rgb(0_0_0/0.9)]">
              <span className="block text-xs font-semibold tracking-wide text-white/80 uppercase">
                {characterName(characters, current.shot.line.speaker)}
                {isSpeakerOffScreen(current.shot) && ' (за кадром)'}
              </span>
              <span className="rounded bg-black/55 box-decoration-clone px-1.5 py-0.5">
                {current.shot.line.text}
              </span>
            </p>
          )}
          {!preload.done && !playing && time === 0 && (
            <div className="absolute inset-x-0 top-0 bg-black/60 px-3 py-2 text-center text-xs">
              Завантажую кадри {preload.loaded}/{preload.total}…
            </div>
          )}
        </div>

        <Scrubber
          segments={segments}
          shots={view.shots}
          total={total}
          time={time}
          onSeek={seek}
          index={index}
        />

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => jump(-1)}
            aria-label="Попередній кадр"
            aria-keyshortcuts="ArrowLeft"
            title="Попередній кадр (←)"
            disabled={index <= 0}
          >
            <SkipBackIcon aria-hidden="true" />
          </Button>
          <Button
            onClick={togglePlay}
            className="min-w-36 flex-1"
            aria-keyshortcuts="Space"
            title="Пробіл"
          >
            {playing ? (
              <PauseIcon aria-hidden="true" />
            ) : atEnd ? (
              <RotateCcwIcon aria-hidden="true" />
            ) : (
              <PlayIcon aria-hidden="true" />
            )}
            {playing ? 'Пауза' : atEnd ? 'Ще раз' : 'Відтворити'}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => jump(1)}
            aria-label="Наступний кадр"
            aria-keyshortcuts="ArrowRight"
            title="Наступний кадр (→)"
            disabled={index >= segments.length - 1}
          >
            <SkipForwardIcon aria-hidden="true" />
          </Button>
        </div>
        <p className="text-center text-sm text-graphite tabular">
          {formatTimecode(time)} / {formatTimecode(total)} · кадр {index + 1} з {segments.length}
        </p>
      </div>

      <div className="flex flex-col gap-6 lg:col-start-2 lg:row-start-2">
        {missingCount > 0 && (
          <p className="rounded-xl border border-rule bg-sheet p-4 text-sm">
            <span className="font-semibold">
              {missingCount} {pluralUk(missingCount, ['кадр', 'кадри', 'кадрів'])} без обраного
              дубля.
            </span>{' '}
            Вони показуються чорною плашкою на свою тривалість, щоб ритм сцени було видно вже зараз.
          </p>
        )}
        {current && <CurrentShot shotView={current} />}
        {current && (
          <ShotTakes
            shotView={current}
            shownTakeId={previewTake?.id ?? current.shot.pickedTakeId}
            busy={busy}
            onShow={showTake}
            onPick={(takeId) => pickTake(current, takeId)}
            onAddTake={() => addTake(current)}
          />
        )}
      </div>
    </section>
  )
}

function CurrentShot({ shotView }: { shotView: ShotView }) {
  const { shot, pickedTake } = shotView
  return (
    <div className="flex flex-col gap-2 border-l-2 border-ink pl-4">
      <p className="text-sm text-graphite tabular">
        Кадр {shot.number} · {SHOT_SIZE_LABELS[shot.shotSize]} · {shot.duration}&nbsp;с
        {pickedTake ? ` · дубль ${pickedTake.number}` : ''}
      </p>
      <p>{shot.action}</p>
      <p className="text-sm text-graphite">
        <span className="sr-only">Місце, час і світло: </span>
        {shot.setting}
        {shot.visualNotes && (
          <>
            {' · '}
            <span className="sr-only">Зміни у вигляді: </span>
            {shot.visualNotes}
          </>
        )}
      </p>
    </div>
  )
}

/** Every picked image stays mounted (no blink on a cut); only the current one is visible. */
const ImageStack = memo(function ImageStack({
  shots,
  index,
}: {
  shots: ShotView[]
  index: number
}) {
  return shots.map((shotView, shotIndex) =>
    shotView.pickedTake?.imageUrl ? (
      <img
        key={shotView.shot.id}
        src={shotView.pickedTake.imageUrl}
        alt=""
        width={360}
        height={640}
        className="absolute inset-0 size-full object-cover"
        style={{ opacity: shotIndex === index ? 1 : 0 }}
      />
    ) : null,
  )
})

interface ScrubberProps {
  segments: TimelineSegment[]
  shots: ShotView[]
  total: number
  time: number
  index: number
  onSeek: (time: number) => void
}

/** The scene timeline doubles as the scrubber: click or drag to seek, arrows move by a second. */
function Scrubber({ segments, shots, total, time, index, onSeek }: ScrubberProps) {
  const seekFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    onSeek(Math.min(total, Math.max(0, ((event.clientX - rect.left) / rect.width) * total)))
  }
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, PageDown: -5, PageUp: 5 }
    if (event.key in steps) {
      event.preventDefault()
      onSeek(Math.min(total, Math.max(0, time + steps[event.key]!)))
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      onSeek(event.key === 'Home' ? 0 : total)
    }
  }
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Позиція в сцені"
      aria-valuemin={0}
      aria-valuemax={Math.round(total)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${formatTimecode(time)} з ${formatTimecode(total)}, кадр ${index + 1}`}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        seekFromPointer(event)
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) seekFromPointer(event)
      }}
      className="relative flex h-9 cursor-pointer touch-none gap-[2px] select-none"
    >
      <ScrubberSegments segments={segments} shots={shots} index={index} />
      <span
        className="pointer-events-none absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded bg-live"
        style={{ left: `${total ? (time / total) * 100 : 0}%` }}
        aria-hidden="true"
      />
    </div>
  )
}

/** Segments re-render only when the current shot changes, not on every playback frame. */
const ScrubberSegments = memo(function ScrubberSegments({
  segments,
  shots,
  index,
}: {
  segments: TimelineSegment[]
  shots: ShotView[]
  index: number
}) {
  return segments.map((segment, segmentIndex) => {
    const shotView = shots[segmentIndex]!
    return (
      <span
        key={shotView.shot.id}
        style={{ flex: `${segment.end - segment.start} 1 0` }}
        className={`flex min-w-0 items-center justify-center overflow-hidden rounded-[3px] text-[11px] font-semibold tabular ${
          shotView.pickedTake
            ? 'bg-ink text-paper'
            : 'bg-paper text-graphite ring-1 ring-rule ring-inset'
        } ${segmentIndex === index ? 'outline-2 outline-offset-1 outline-live' : ''}`}
      >
        {shotView.shot.number}
      </span>
    )
  })
})

/** Loads every picked image up front, so cuts do not blink during playback. */
function usePreloadedImages(shots: ShotView[]) {
  const urls = useMemo(
    () =>
      shots
        .map((shotView) => shotView.pickedTake?.imageUrl)
        .filter((url): url is string => Boolean(url)),
    [shots],
  )
  const key = urls.join('|')
  // Progress is tagged with its key, so a new set of images starts from zero without a reset effect.
  const [progress, setProgress] = useState({ key, loaded: 0 })
  const loaded = progress.key === key ? progress.loaded : 0
  useEffect(() => {
    const images = key
      ? key.split('|').map((url) => {
          const image = new Image()
          const settle = () =>
            setProgress((previous) => ({
              key,
              loaded: previous.key === key ? previous.loaded + 1 : 1,
            }))
          image.onload = settle
          image.onerror = settle
          image.src = url
          return image
        })
      : []
    return () => images.forEach((image) => (image.onload = image.onerror = null))
  }, [key])
  return { loaded: Math.min(loaded, urls.length), total: urls.length, done: loaded >= urls.length }
}
