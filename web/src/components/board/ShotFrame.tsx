import { useState } from 'react'
import { CheckIcon, TriangleAlertIcon } from 'lucide-react'
import { type Take } from '@storyboard/shared'
import { useElapsedSeconds } from '@/hooks/useNow'
import { formatTimecode } from '@/lib/timeline'

interface ShotFrameProps {
  take: Take | null
  shotNumber: number
  queuePosition: number | null
  concurrency: number
  picked: boolean
  outdated: boolean
  hasUsableTake: boolean
}

const FRAME = 'relative aspect-[9/16] overflow-hidden rounded-lg'

/** Fixed 9:16 box: every state fills the same space, so arriving results never shift the page. */
export function ShotFrame({
  take,
  shotNumber,
  queuePosition,
  concurrency,
  picked,
  outdated,
  hasUsableTake,
}: ShotFrameProps) {
  const elapsed = useElapsedSeconds(take?.status === 'generating' ? take.startedAt : null)

  if (!take) {
    return (
      <div
        className={`${FRAME} flex flex-col items-center justify-center gap-3 border-2 border-dashed border-rule p-4 text-center`}
      >
        <p className="text-sm text-graphite">Кадр ще не генерували</p>
      </div>
    )
  }

  if (take.status === 'generating') {
    return (
      <div className={`${FRAME} shimmer bg-live-soft`}>
        <div className="relative flex h-full flex-col items-center justify-center gap-1 p-3 text-center">
          <p className="font-slate text-4xl leading-none font-semibold text-live tabular">
            {formatTimecode(elapsed)}
          </p>
          <p className="text-sm font-medium text-live">Генерується дубль {take.number}</p>
          <p className="text-xs text-graphite">зазвичай 5–20&nbsp;с</p>
        </div>
      </div>
    )
  }

  if (take.status === 'queued') {
    return (
      <div className={`${FRAME} hatch`}>
        <div className="relative flex h-full flex-col items-center justify-center gap-1 p-3 text-center">
          <p className="font-slate text-4xl leading-none font-semibold tabular">
            {queuePosition ? `№${queuePosition}` : '…'}
          </p>
          <p className="text-sm font-medium">у черзі</p>
          <p className="text-xs text-graphite">
            Почнеться, щойно звільниться один із {concurrency} слотів
          </p>
        </div>
      </div>
    )
  }

  if (take.status === 'error') {
    return (
      <div
        className={`${FRAME} flex flex-col items-center justify-center gap-2 bg-alert-soft p-3 text-center text-alert`}
      >
        <TriangleAlertIcon className="size-7" aria-hidden="true" />
        <p className="text-sm font-semibold">Дубль {take.number} не згенерувався</p>
        <p className="text-xs text-ink">{take.error}</p>
        {hasUsableTake && <p className="text-xs text-graphite">Попередні дублі збережені</p>}
      </div>
    )
  }

  return (
    <FrameImage
      key={take.id}
      take={take}
      shotNumber={shotNumber}
      picked={picked}
      outdated={outdated}
    />
  )
}

function FrameImage({
  take,
  shotNumber,
  picked,
  outdated,
}: {
  take: Take
  shotNumber: number
  picked: boolean
  outdated: boolean
}) {
  const [loadState, setLoadState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  return (
    <div className={`${FRAME} bg-sheet`}>
      {loadState === 'loading' && <div className="shimmer absolute inset-0" aria-hidden="true" />}
      {loadState === 'failed' ? (
        <div className="absolute inset-0 flex items-center justify-center p-3 text-center text-xs text-graphite">
          Не вдалося завантажити зображення. Перевірте інтернет.
        </div>
      ) : (
        <img
          src={take.imageUrl ?? undefined}
          alt={`Кадр ${shotNumber}, дубль ${take.number}`}
          width={360}
          height={640}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoadState('loaded')}
          onError={() => setLoadState('failed')}
          className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${loadState === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      <span
        className="absolute bottom-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white"
        aria-hidden="true"
      >
        Дубль {take.number}
      </span>
      <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
        {picked && (
          <span className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-1 text-xs font-semibold text-ink shadow">
            <CheckIcon className="size-3.5" strokeWidth={3} aria-hidden="true" />У сцені
          </span>
        )}
        {outdated && (
          <span
            className="rounded-full bg-black/60 px-2 py-0.5 text-xs text-white"
            title="Кадр або персонажа змінено після цього дубля"
          >
            зроблено до правки
          </span>
        )}
      </div>
    </div>
  )
}
