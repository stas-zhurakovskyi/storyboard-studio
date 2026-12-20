import { pluralUk } from '@storyboard/shared'
import { useDeleteScene } from '@/api/useBoard'
import { errorMessage, useNotices } from '@/components/Notices'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { SceneTab } from '@/lib/board'

interface DeleteSceneDialogProps {
  tab: SceneTab
  onCancel: () => void
  onDeleted: () => void
}

/** Closing a scene tab deletes the scene for good, so the producer confirms it first. */
export function DeleteSceneDialog({ tab, onCancel, onDeleted }: DeleteSceneDialogProps) {
  const { notify } = useNotices()
  const deleteScene = useDeleteScene()
  const pending = deleteScene.isPending
  const shotCount = tab.totalShots

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent showCloseButton={false} className="p-5 sm:max-w-[460px] sm:p-6">
        <DialogHeader className="gap-2">
          <DialogTitle className="font-slate text-2xl leading-tight font-semibold">
            Видалити сцену?
          </DialogTitle>
          <DialogDescription className="text-sm text-pretty text-graphite">
            Закриття вкладки видаляє сцену «
            <span className="font-medium text-ink">{tab.heading}</span>»
            {shotCount > 0 &&
              ` разом із ${shotCount} ${pluralUk(shotCount, ['кадром', 'кадрами', 'кадрами'])} і всіма дублями`}
            .{' '}
            {tab.state === 'splitting'
              ? 'Розбиття на кадри зупиниться. '
              : tab.state === 'working'
                ? 'Дублі в черзі не згенеруються. '
                : ''}
            Повернути її не вийде.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="-mx-5 -mb-5 border-rule bg-sheet/50 px-5 py-4 sm:-mx-6 sm:-mb-6 sm:px-6">
          <DialogClose render={<Button variant="outline" />} disabled={pending}>
            Скасувати
          </DialogClose>
          <Button
            variant="destructive"

            disabled={pending}
            onClick={() =>
              deleteScene.mutate(tab.id, {
                onSuccess: onDeleted,
                onError: (error) => notify(errorMessage(error)),
              })
            }
          >
            {pending ? 'Видаляю…' : 'Видалити сцену'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
