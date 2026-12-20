import { useCallback, useEffect, useState } from 'react'
import { type BoardState, type GenerateTakesRequest, countActiveTakes } from '@storyboard/shared'
import type { BoardActions } from '@/api/useBoard'
import { errorMessage, useNotices } from '@/components/Notices'
import type { SceneView } from '@/lib/board'
import { LlmLogDialog } from './LlmLogDialog'
import { SceneHeader } from './SceneHeader'
import { ShotCard } from './ShotCard'
import { ShotEditorDialog } from './ShotEditorDialog'

interface BoardViewProps {
  view: SceneView
  state: BoardState
  actions: BoardActions
}

/** Scrolls to a card and moves keyboard focus there, so Tab continues from that shot. */
export function scrollToShot(shotNumber: number) {
  const card = document.getElementById(`shot-${shotNumber}`)
  if (!card) return
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  card.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  card.focus({ preventScroll: true })
}

/** The producer's main screen: progress on top, shot cards in order. */
export function BoardView({ view, state, actions }: BoardViewProps) {
  const { notify, announce } = useNotices()
  const [editingShotId, setEditingShotId] = useState<string | null>(null)
  const [llmLogOpen, setLlmLogOpen] = useState(false)
  const sceneId = view.scene.id
  const editingView = view.shots.find((shotView) => shotView.shot.id === editingShotId) ?? null
  const editingShot = editingView?.shot ?? null

  // Coming back from the animatic ("Замінити дубль") lands on the right card.
  useEffect(() => {
    const match = /^#shot-(\d+)$/.exec(window.location.hash)
    if (match) requestAnimationFrame(() => scrollToShot(Number(match[1])))
  }, [])

  const { addTake, pickTake } = actions
  // mutate and reset are stable; the mutation objects themselves change on every render.
  const { mutate: addTakeMutate } = addTake
  const { mutate: pickTakeMutate } = pickTake
  const { reset: resetEditShot } = actions.editShot
  const handleAddTake = useCallback(
    (shotId: string) => addTakeMutate(shotId, { onError: (error) => notify(errorMessage(error)) }),
    [addTakeMutate, notify],
  )
  const handlePick = useCallback(
    (shotId: string, takeId: string | null) =>
      pickTakeMutate(
        { shotId, takeId },
        {
          onSuccess: (shot) =>
            announce(
              takeId
                ? `Кадр ${shot.number}: дубль у сцені`
                : `Кадр ${shot.number}: дубль прибрано зі сцени`,
            ),
          onError: (error) => notify(errorMessage(error)),
        },
      ),
    [pickTakeMutate, notify, announce],
  )
  const handleEdit = useCallback(
    (shotId: string) => {
      resetEditShot()
      setEditingShotId(shotId)
    },
    [resetEditShot],
  )

  const generate = (shotStatus: GenerateTakesRequest['shotStatus']) =>
    actions.generateTakes.mutate(
      { sceneId, shotStatus },
      {
        onSuccess: ({ queuedTakeCount }) =>
          announce(`У черзі генерації ${queuedTakeCount} нових дублів`),
        onError: (error) => notify(errorMessage(error)),
      },
    )
  const generatingFor = actions.generateTakes.isPending
    ? actions.generateTakes.variables?.shotStatus
    : null
  const busyShotId = addTake.isPending
    ? addTake.variables
    : pickTake.isPending
      ? pickTake.variables?.shotId
      : null

  return (
    <>
      <SceneHeader
        view={view}
        queue={state.queue}
        pending={{ generateIdle: generatingFor === 'idle', retryFailed: generatingFor === 'error' }}
        onGenerateIdle={() => generate('idle')}
        onRetryFailed={() => generate('error')}
        onOpenLlmLog={() => setLlmLogOpen(true)}
        onJumpToShot={scrollToShot}
      />
      <section aria-labelledby="shots-heading" className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
        <h2 id="shots-heading" className="sr-only">
          Кадри
        </h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(212px,1fr))] sm:gap-5">
          {view.shots.map((shotView) => (
            <ShotCard
              key={shotView.shot.id}
              view={shotView}
              characters={state.characters}
              // Only cards with a waiting take show a queue position; the rest skip queue updates.
              queue={shotView.takes.some((take) => take.status === 'queued') ? state.queue : null}
              busy={busyShotId === shotView.shot.id}
              onAddTake={handleAddTake}
              onPick={handlePick}
              onEdit={handleEdit}
            />
          ))}
        </div>
      </section>

      {editingShot && (
        <ShotEditorDialog
          key={editingShot.id}
          shot={editingShot}
          characters={state.characters}
          locked={editingView !== null && countActiveTakes(editingView.takes) > 0}
          saving={actions.editShot.isPending}
          serverError={actions.editShot.error ? errorMessage(actions.editShot.error) : null}
          onClose={() => setEditingShotId(null)}
          onSave={(changes) =>
            actions.editShot.mutate(
              { shotId: editingShot.id, changes },
              {
                onSuccess: (shot) => {
                  setEditingShotId(null)
                  announce(`Кадр ${shot.number} збережено`)
                },
              },
            )
          }
        />
      )}
      {llmLogOpen && (
        <LlmLogDialog
          scene={view.scene}
          characters={state.characters}
          onClose={() => setLlmLogOpen(false)}
        />
      )}
    </>
  )
}
