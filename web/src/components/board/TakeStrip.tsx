import { CheckIcon } from 'lucide-react'
import type { Take } from '@storyboard/shared'
import { TAKE_STATUS_LABELS } from './labels'

interface TakeStripProps {
  takes: Take[]
  shownTakeId: string | null
  pickedTakeId: string | null
  onShow: (takeId: string) => void
  /** `small` on a board card, `large` next to the scene player. */
  size?: 'small' | 'large'
}

const THUMBNAIL_SIZE = { small: 'h-11 w-[25px]', large: 'h-20 w-[45px]' }

/** All takes of a shot, oldest first: click to compare; the picked one carries a check. */
export function TakeStrip({
  takes,
  shownTakeId,
  pickedTakeId,
  onShow,
  size = 'small',
}: TakeStripProps) {
  if (takes.length === 0) return <p className="text-xs text-graphite">Дублів ще немає</p>
  return (
    <>
      {takes.map((take) => {
        const shown = take.id === shownTakeId
        const picked = take.id === pickedTakeId
        return (
          <button
            key={take.id}
            type="button"
            onClick={() => onShow(take.id)}
            aria-pressed={shown}
            aria-label={`Дубль ${take.number}, ${TAKE_STATUS_LABELS[take.status]}${picked ? ', у сцені' : ''}`}
            className={`relative ${THUMBNAIL_SIZE[size]} shrink-0 rounded-[4px] before:absolute before:-inset-x-2 before:-inset-y-0.5 before:content-[''] ${
              shown
                ? 'ring-2 ring-ink ring-offset-2 ring-offset-paper'
                : 'ring-1 ring-rule hover:ring-graphite'
            }`}
          >
            <span className="absolute inset-0 overflow-hidden rounded-[4px]">
              {take.status === 'done' && take.imageUrl && (
                <img
                  src={take.imageUrl}
                  alt=""
                  width={size === 'small' ? 25 : 45}
                  height={size === 'small' ? 44 : 80}
                  loading="lazy"
                  className="size-full object-cover"
                />
              )}
              {take.status === 'error' && (
                <span
                  className="absolute inset-0 flex items-center justify-center bg-alert-soft text-sm font-bold text-alert"
                  aria-hidden="true"
                >
                  !
                </span>
              )}
              {take.status === 'generating' && (
                <span className="shimmer absolute inset-0 bg-live-soft" aria-hidden="true" />
              )}
              {take.status === 'queued' && (
                <span className="absolute inset-0 hatch" aria-hidden="true" />
              )}
            </span>
            {picked && (
              <span
                className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-ink text-paper"
                aria-hidden="true"
              >
                <CheckIcon className="size-2.5" strokeWidth={3} />
              </span>
            )}
          </button>
        )
      })}
    </>
  )
}
