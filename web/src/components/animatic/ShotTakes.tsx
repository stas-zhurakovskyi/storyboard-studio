import { useId } from 'react'
import { ACTIVE_TAKES_PER_SHOT_MAX, TAKE_LIMIT_MESSAGE, countActiveTakes } from '@storyboard/shared'
import { DisabledReason } from '@/components/DisabledReason'
import { Button } from '@/components/ui/button'
import type { ShotView } from '@/lib/board'
import { TakeStrip } from '../board/TakeStrip'

interface ShotTakesProps {
  shotView: ShotView
  /** The take in the player: a previewed one, else the picked one. */
  shownTakeId: string | null
  busy: boolean
  onShow: (takeId: string) => void
  onPick: (takeId: string) => void
  onAddTake: () => void
}

/** Takes of the current shot next to the player: compare, put one into the cut, order one more. */
export function ShotTakes({
  shotView,
  shownTakeId,
  busy,
  onShow,
  onPick,
  onAddTake,
}: ShotTakesProps) {
  const headingId = useId()
  const { shot, takes } = shotView
  const shownTake = takes.find((take) => take.id === shownTakeId) ?? null
  const canPick = shownTake?.status === 'done' && shownTake.id !== shot.pickedTakeId
  const takeLimitReached = countActiveTakes(takes) >= ACTIVE_TAKES_PER_SHOT_MAX

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-sm font-medium">
        Дублі кадру {shot.number}
      </h2>
      <div className="flex min-h-24 items-center gap-3 overflow-x-auto px-1.5 py-2">
        <TakeStrip
          size="large"
          takes={takes}
          shownTakeId={shownTakeId}
          pickedTakeId={shot.pickedTakeId}
          onShow={onShow}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {canPick && (
          <Button size="compact" disabled={busy} onClick={() => onPick(shownTake.id)}>
            Підтвердити · дубль {shownTake.number}
          </Button>
        )}
        <DisabledReason reason={takeLimitReached ? TAKE_LIMIT_MESSAGE : undefined}>
          <Button
            variant="outline"
            size="compact"
            disabled={busy || takeLimitReached}
            onClick={onAddTake}
          >
            {takes.length > 0 ? 'Ще дубль' : 'Згенерувати кадр'}
          </Button>
        </DisabledReason>
      </div>
    </section>
  )
}
