import type { Character } from '@storyboard/shared'
import { useCharacterActions } from '@/api/useBoard'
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

/** Deleting a character cannot be undone, so the producer confirms it first. */
export function DeleteCharacterDialog({
  character,
  onClose,
}: {
  character: Character
  onClose: () => void
}) {
  const { notify } = useNotices()
  const { deleteCharacter } = useCharacterActions()
  const pending = deleteCharacter.isPending

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent showCloseButton={false} className="p-5 sm:max-w-[460px] sm:p-6">
        <DialogHeader className="gap-2">
          <DialogTitle className="font-slate text-2xl leading-tight font-semibold">
            Видалити персонажа?
          </DialogTitle>
          <DialogDescription className="text-sm text-pretty text-graphite">
            <span className="font-medium text-ink">{character.name}</span> зникне з довідника. Сцену
            з його репліками Gemini не розіб’є, поки персонажа не додати знову. Повернути
            зовнішність і одяг не вийде.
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
              deleteCharacter.mutate(character.id, {
                onSuccess: onClose,
                onError: (error) => notify(errorMessage(error)),
              })
            }
          >
            {pending ? 'Видаляю…' : 'Видалити персонажа'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
