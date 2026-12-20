import { useRef } from 'react'
import { type QueueSnapshot, pluralUk } from '@storyboard/shared'
import { RouteLink } from '@/components/RouteLink'
import { Button, buttonVariants } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useElementWidth } from '@/hooks/useElementWidth'
import { type SceneView } from '@/lib/board'
import {
  TIMELINE_GAP_WITHOUT_NUMBERS_PIXELS,
  TIMELINE_GAP_WITH_NUMBERS_PIXELS,
  timelineShowsNumbers,
} from '@/lib/timeline'
import { cn } from '@/lib/utils'
import { SHOT_STATUS_LABELS } from './labels'
import { formatTimecode } from '@/lib/timeline'

interface SceneHeaderProps {
  view: SceneView
  queue: QueueSnapshot
  pending: { generateIdle: boolean; retryFailed: boolean }
  onGenerateIdle: () => void
  onRetryFailed: () => void
  onOpenLlmLog: () => void
  onJumpToShot: (shotNumber: number) => void
}

type SegmentState = 'picked' | 'ready' | 'generating' | 'queued' | 'error' | 'idle'

const SEGMENT_CLASS: Record<SegmentState, string> = {
  picked: 'bg-ink text-paper',
  ready: 'bg-paper text-ink ring-2 ring-inset ring-ink',
  generating: 'seg-live bg-live text-paper',
  queued: 'hatch text-ink',
  error: 'bg-alert text-paper',
  idle: 'bg-paper text-graphite ring-1 ring-inset ring-rule',
}

/** Scene progress at a glance: "N з M у сцені", a timeline proportional to shot length, queue load. */
export function SceneHeader({
  view,
  queue,
  pending,
  onGenerateIdle,
  onRetryFailed,
  onOpenLlmLog,
  onJumpToShot,
}: SceneHeaderProps) {
  const { scene, shots, progress, awaitingPickCount, allPicked } = view
  const counts = progress.statusCounts
  const running = queue.runningTakeIds.length
  const repairedAttempts = scene.llmAttempts.length
  const animatic = { name: 'animatic', sceneId: scene.id } as const
  const chips = [
    { count: counts.generating, label: 'генерується', swatch: 'bg-live' },
    { count: counts.queued, label: 'чекає в черзі', swatch: 'hatch ring-1 ring-rule' },
    { count: counts.error, label: 'з помилкою', swatch: 'bg-alert' },
    { count: awaitingPickCount, label: 'чекає вибору дубля', swatch: 'ring-2 ring-inset ring-ink' },
    { count: counts.idle, label: 'не запущено', swatch: 'ring-1 ring-inset ring-rule' },
  ].filter((chip) => chip.count > 0)

  return (
    <>
      {allPicked && (
        <div className="bg-ink text-paper">
          <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
            <p className="font-slate text-xl leading-tight font-semibold sm:text-2xl">
              Усі кадри у сцені · тривалість {formatTimecode(progress.durationSeconds)}
            </p>
            <div className="ml-auto flex flex-wrap gap-2">
              <RouteLink
                to={animatic}
                className={cn(
                  buttonVariants({ size: 'compact' }),
                  'bg-paper text-ink hover:bg-paper/85',
                )}
              >
                Переглянути сцену
              </RouteLink>
            </div>
          </div>
        </div>
      )}
      <section aria-labelledby="scene-heading" className="border-b border-rule">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <h1
              id="scene-heading"
              tabIndex={-1}
              className="grow basis-[min(100%,28rem)] font-slate text-2xl leading-tight font-semibold [text-wrap:balance] outline-none sm:text-[28px]"
            >
              {scene.heading}
            </h1>
            {repairedAttempts > 0 && (
              <button
                type="button"
                onClick={onOpenLlmLog}
                className="text-sm text-graphite underline decoration-rule underline-offset-4 hover:text-ink"
              >
                {repairedAttempts === 1
                  ? 'Перевірено кодом з 1-ї спроби'
                  : `Перевірено кодом · виправлено з ${repairedAttempts}-ї спроби`}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div className="shrink-0">
              <p className="font-slate text-4xl leading-none font-semibold tabular">
                {progress.pickedShots}{' '}
                <span className="text-2xl text-graphite">з {progress.totalShots}</span>
              </p>
              <p className="text-sm text-graphite">
                {pluralUk(progress.totalShots, ['кадру', 'кадрів', 'кадрів'])} у сцені
              </p>
            </div>
            <div className="min-w-[260px] flex-1">
              <SceneTimeline shots={shots} onJumpToShot={onJumpToShot} />
              <div className="mt-1 flex justify-between text-xs text-graphite tabular">
                <span>0:00</span>
                <span>
                  {formatTimecode(progress.durationSeconds)}, {progress.totalShots}{' '}
                  {pluralUk(progress.totalShots, ['кадр', 'кадри', 'кадрів'])}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {chips.length > 0 && (
              <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm" aria-label="Стан кадрів">
                {chips.map((chip) => (
                  <li key={chip.label} className="inline-flex items-center gap-2">
                    <span className={`size-3 rounded-[3px] ${chip.swatch}`} aria-hidden="true" />
                    <span>
                      <span className="font-semibold tabular">{chip.count}</span> {chip.label}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="inline-flex items-center gap-2 text-sm text-graphite">
              <span className="inline-flex gap-0.5" aria-hidden="true">
                {Array.from({ length: queue.concurrency }, (_, index) => (
                  <span
                    key={index}
                    className={`h-3 w-1.5 rounded-sm ${index < running ? 'bg-live' : 'bg-rule'}`}
                  />
                ))}
              </span>
              Слоти генерації:{' '}
              <span className="font-medium text-ink tabular">
                {running} з {queue.concurrency}
              </span>
              {queue.queuedTakeIds.length > 0 && (
                <span className="tabular">· у черзі {queue.queuedTakeIds.length}</span>
              )}
            </p>
            <div className="ml-auto flex flex-wrap gap-2">
              {counts.idle > 0 && (
                <Button size="compact" onClick={onGenerateIdle} disabled={pending.generateIdle}>
                  Згенерувати всі ({counts.idle})
                </Button>
              )}
              {counts.error > 0 && (
                <Button
                  variant="destructive"
                  size="compact"
                  onClick={onRetryFailed}
                  disabled={pending.retryFailed}
                >
                  Перезапустити впалі ({counts.error})
                </Button>
              )}
              {!allPicked && (
                <RouteLink
                  to={animatic}
                  className={buttonVariants({ variant: 'outline', size: 'compact' })}
                >
                  Переглянути сцену
                </RouteLink>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

/**
 * Always as wide as the header, whatever the number of shots: segments shrink with their
 * duration and lose the numbers once the shortest one cannot fit a number. The tooltip names
 * the shot either way.
 */
function SceneTimeline({
  shots,
  onJumpToShot,
}: Pick<SceneHeaderProps, 'onJumpToShot'> & Pick<SceneView, 'shots'>) {
  const timelineRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(timelineRef)
  const showNumbers = timelineShowsNumbers(
    width,
    shots.map(({ shot }) => shot.duration),
  )
  return (
    <div
      ref={timelineRef}
      className="flex"
      style={{
        gap: showNumbers ? TIMELINE_GAP_WITH_NUMBERS_PIXELS : TIMELINE_GAP_WITHOUT_NUMBERS_PIXELS,
      }}
      role="group"
      aria-label="Кадри сцени по порядку, ширина відповідає тривалості"
    >
      {shots.map(({ shot, status, pickedTake }) => {
        const state: SegmentState = pickedTake ? 'picked' : status
        const label = `Кадр ${shot.number}, ${pickedTake ? 'у сцені' : SHOT_STATUS_LABELS[status].toLowerCase()}, ${shot.duration}\u00a0с`
        return (
          <Tooltip key={shot.id}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={() => onJumpToShot(shot.number)}
                  style={{ flex: `${shot.duration} 1 0` }}
                  className={`flex h-9 min-w-0 items-center justify-center overflow-hidden rounded-[3px] text-xs font-semibold tabular ${SEGMENT_CLASS[state]}`}
                  aria-label={label}
                />
              }
            >
              {showNumbers && shot.number}
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}
