import { memo, useState } from 'react'
import { MapPinIcon, PencilIcon, ShirtIcon, TimerIcon } from 'lucide-react'
import {
  type Character,
  type QueueSnapshot,
  ACTIVE_TAKES_PER_SHOT_MAX,
  SHOT_LOCKED_MESSAGE,
  TAKE_LIMIT_MESSAGE,
  characterName,
  countActiveTakes,
  countWords,
  maxWordCountForDuration,
} from '@storyboard/shared'
import { DisabledReason } from '@/components/DisabledReason'
import { Button } from '@/components/ui/button'
import {
  type ShotView,
  characterSwatch,
  defaultTakeId,
  isSpeakerOffScreen,
  isTakeOutdated,
  queuePosition,
} from '@/lib/board'
import { SHOT_SIZE_LABELS, SHOT_STATUS_LABELS } from './labels'
import { ShotFrame } from './ShotFrame'
import { TakeStrip } from './TakeStrip'

interface ShotCardProps {
  view: ShotView
  characters: Character[]
  /** Null when none of the shot's takes is waiting in the queue. */
  queue: QueueSnapshot | null
  busy: boolean
  onAddTake: (shotId: string) => void
  onPick: (shotId: string, takeId: string | null) => void
  onEdit: (shotId: string) => void
}

const STATUS_CHIP: Record<ShotView['status'], string> = {
  idle: 'border border-dashed border-graphite/60 text-graphite',
  queued: 'bg-sheet text-graphite',
  generating: 'bg-live-soft text-live',
  ready: 'border border-ink text-ink',
  error: 'bg-alert-soft text-alert',
}

export const ShotCard = memo(function ShotCard({
  view,
  characters,
  queue,
  busy,
  onAddTake,
  onPick,
  onEdit,
}: ShotCardProps) {
  const { shot, takes, status, pickedTake } = view
  // A clicked thumbnail stays shown until a new take appears; then the card follows the new one.
  const [manualChoice, setManualChoice] = useState<{ takeId: string; takeCount: number } | null>(
    null,
  )
  const shownTakeId =
    manualChoice && manualChoice.takeCount === takes.length
      ? manualChoice.takeId
      : defaultTakeId(takes, shot.pickedTakeId)
  const shownTake = takes.find((take) => take.id === shownTakeId) ?? null
  const shownIsPicked = shownTake !== null && shownTake.id === shot.pickedTakeId
  const hasUsableTake = takes.some((take) => take.status === 'done')
  // Same rules as the server: no edits while takes are in work, at most two of them per shot.
  const activeTakeCount = countActiveTakes(takes)
  const locked = activeTakeCount > 0
  const takeLimitReached = activeTakeCount >= ACTIVE_TAKES_PER_SHOT_MAX
  const addTakeHint = takeLimitReached ? TAKE_LIMIT_MESSAGE : undefined
  const ring = pickedTake
    ? 'ring-2 ring-ink'
    : status === 'error'
      ? 'ring-2 ring-alert'
      : status === 'generating'
        ? 'ring-1 ring-live/50'
        : 'ring-1 ring-rule'
  const speakerOffScreen = isSpeakerOffScreen(shot)
  const headingId = `shot-${shot.number}-heading`

  let mainAction
  if (!shownTake) {
    mainAction = (
      <Button className="w-full" disabled={busy} onClick={() => onAddTake(shot.id)}>
        Згенерувати кадр
      </Button>
    )
  } else if (shownTake.status === 'error') {
    // A failed take has nothing to pick: "Спробувати ще раз" takes the "Ще дубль" place below.
    mainAction = null
  } else if (shownTake.status === 'done' && shownIsPicked) {
    mainAction = (
      <Button
        variant="outline"
        className="w-full"
        disabled={busy}
        onClick={() => onPick(shot.id, null)}
      >
        Прибрати зі сцени
      </Button>
    )
  } else if (shownTake.status === 'done') {
    mainAction = (
      <Button className="w-full" disabled={busy} onClick={() => onPick(shot.id, shownTake.id)}>
        Підтвердити · дубль {shownTake.number}
      </Button>
    )
  } else {
    mainAction = (
      <p className="flex h-11 w-full items-center justify-center text-center text-xs text-graphite">
        Редагувати кадр можна після генерації
      </p>
    )
  }

  const editButton = (
    <DisabledReason reason={locked ? SHOT_LOCKED_MESSAGE : undefined} className="flex">
      <Button
        variant="outline"
        size="icon"
        disabled={locked}
        onClick={() => onEdit(shot.id)}
        aria-label={`Редагувати кадр ${shot.number}`}
      >
        <PencilIcon aria-hidden="true" />
      </Button>
    </DisabledReason>
  )

  return (
    <article
      id={`shot-${shot.number}`}
      tabIndex={-1}
      aria-labelledby={headingId}
      className={`flex scroll-mt-16 flex-col gap-3 rounded-xl bg-paper p-3 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-live ${ring}`}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {/* "2 | ⏱ 2 с": a rule and a timer icon, so number and length never read as one figure. */}
        <h3
          id={headingId}
          className="shrink-0 font-slate text-3xl leading-none font-semibold tabular"
        >
          <span className="sr-only">Кадр </span>
          {shot.number}
        </h3>
        <span className="h-5 w-px bg-rule" aria-hidden="true" />
        <p className="inline-flex shrink-0 items-center gap-1 text-xs whitespace-nowrap text-graphite tabular">
          <TimerIcon className="size-3.5" aria-hidden="true" />
          <span className="sr-only">Тривалість </span>
          {shot.duration}&nbsp;с
        </p>
        <span
          className={`ml-auto inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-medium whitespace-nowrap ${STATUS_CHIP[status]}`}
        >
          {status === 'generating' && (
            <span className="size-1.5 pulse-dot rounded-full bg-live" aria-hidden="true" />
          )}
          {SHOT_STATUS_LABELS[status]}
        </span>
      </header>

      <ShotFrame
        take={shownTake}
        shotNumber={shot.number}
        queuePosition={shownTake && queue ? queuePosition(queue, shownTake.id) : null}
        concurrency={queue?.concurrency ?? 0}
        picked={shownIsPicked}
        outdated={shownTake?.status === 'done' && isTakeOutdated(shownTake, shot, characters)}
        hasUsableTake={hasUsableTake}
      />

      <div className="flex h-14 items-center gap-2.5 overflow-x-auto px-1.5">
        <TakeStrip
          takes={takes}
          shownTakeId={shownTakeId}
          pickedTakeId={shot.pickedTakeId}
          onShow={(takeId) => setManualChoice({ takeId, takeCount: takes.length })}
        />
      </div>

      <div className="flex flex-col gap-1 text-xs text-graphite">
        <p className="flex items-center gap-1.5" title={shot.setting}>
          <MapPinIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only">Місце, час і світло: </span>
          <span className="truncate">{shot.setting}</span>
        </p>
        {shot.visualNotes && (
          <p className="flex items-center gap-1.5" title={shot.visualNotes}>
            <ShirtIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">Зміни у вигляді: </span>
            <span className="truncate">{shot.visualNotes}</span>
          </p>
        )}
      </div>

      <p className="line-clamp-3 min-h-[3lh] text-xs leading-snug" title={shot.action}>
        <span className="font-medium text-graphite">{SHOT_SIZE_LABELS[shot.shotSize]}.</span>{' '}
        {shot.action}
      </p>

      {shot.line ? (
        <blockquote
          className="min-h-[4lh] border-l-2 border-rule pl-2.5 text-xs"
          title={shot.line.text}
        >
          <span className="font-semibold">{characterName(characters, shot.line.speaker)}</span>
          {speakerOffScreen && <span className="text-graphite"> (за кадром)</span>}
          <span className="line-clamp-3">«{shot.line.text}»</span>
        </blockquote>
      ) : (
        <p className="min-h-[4lh] text-xs text-graphite italic">Без репліки</p>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-graphite">
        {shot.characters.map((characterId) => (
          <span key={characterId} className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-full"
              style={{ background: characterSwatch(characters, characterId) }}
              aria-hidden="true"
            />
            {characterName(characters, characterId)}
          </span>
        ))}
        {shot.line && (
          <span className="ml-auto tabular">
            {countWords(shot.line.text)}/{maxWordCountForDuration(shot.duration)} слів
          </span>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2">
        {mainAction}
        <div className="flex gap-2">
          {shownTake ? (
            // Both add a take: "Спробувати ще раз" after a failure, "Ще дубль" otherwise.
            <DisabledReason reason={addTakeHint} className="flex flex-1">
              <Button
                variant={shownTake.status === 'error' ? 'destructive' : 'outline'}
                className="flex-1"
                disabled={busy || takeLimitReached}
                onClick={() => onAddTake(shot.id)}
              >
                {shownTake.status === 'error' ? 'Спробувати ще раз' : 'Ще дубль'}
              </Button>
            </DisabledReason>
          ) : (
            <span className="flex-1" />
          )}
          {editButton}
        </div>
      </div>
    </article>
  )
})
