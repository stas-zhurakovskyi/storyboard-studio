import { useId, useState } from 'react'
import {
  type Character,
  type CreateCharacterRequest,
  CHARACTER_DESCRIPTION_MAX_LENGTH,
  CHARACTER_NAME_MAX_LENGTH,
  createCharacterRequestSchema,
  duplicateCharacterName,
  duplicateCharacterNameMessage,
} from '@storyboard/shared'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/FormField'

interface CharacterDialogProps {
  /** null: a new character. */
  character: Character | null
  characters: readonly Character[]
  saving: boolean
  serverError: string | null
  onSave: (fields: CreateCharacterRequest) => void
  onClose: () => void
}

type Field = keyof CreateCharacterRequest

/** Add or edit a character with the same schema and duplicate-name rule the server applies. */
export function CharacterDialog({
  character,
  characters,
  saving,
  serverError,
  onSave,
  onClose,
}: CharacterDialogProps) {
  const [fields, setFields] = useState<CreateCharacterRequest>({
    name: character?.name ?? '',
    look: character?.look ?? '',
    outfit: character?.outfit ?? '',
  })
  // Errors show once a field was left or the form was submitted, not while typing the first letter.
  const [touched, setTouched] = useState<Record<Field, boolean>>({
    name: false,
    look: false,
    outfit: false,
  })
  const ids = { name: useId(), look: useId(), outfit: useId() }

  const parsed = createCharacterRequestSchema.safeParse(fields)
  const errors: Record<Field, string | null> = { name: null, look: null, outfit: null }
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as Field
      errors[field] ??= issue.message
    }
  }
  if (!errors.name && duplicateCharacterName(characters, fields.name, character?.id)) {
    errors.name = duplicateCharacterNameMessage(fields.name)
  }
  const valid = !errors.name && !errors.look && !errors.outfit
  const shownError = (field: Field) => (touched[field] ? errors[field] : null)

  const fieldProps = (field: Field) => ({
    id: ids[field],
    value: fields[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setFields((current) => ({ ...current, [field]: event.target.value })),
    onBlur: () => setTouched((current) => ({ ...current, [field]: true })),
    autoComplete: 'off',
    spellCheck: false,
    'aria-invalid': shownError(field) ? true : undefined,
    'aria-describedby': `${ids[field]}-hint`,
  })

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-5 sm:max-w-[520px] sm:p-6 [&>[data-slot=dialog-close]]:top-4 [&>[data-slot=dialog-close]]:right-4 sm:[&>[data-slot=dialog-close]]:top-5 sm:[&>[data-slot=dialog-close]]:right-5">
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            setTouched({ name: true, look: true, outfit: true })
            if (valid && parsed.success && !saving) onSave(parsed.data)
          }}
        >
          <DialogHeader className="gap-1.5 pr-10">
            <DialogTitle className="font-slate text-3xl leading-none font-semibold">
              {character ? character.name : 'Новий персонаж'}
            </DialogTitle>
            <DialogDescription className="text-sm text-balance text-graphite">
              {character
                ? 'Нові дублі з цим персонажем отримають оновлений опис. Готові лишаться як є.'
                : 'Gemini зможе дати йому місце в кадрі й репліки у сценах, які ви розіб’єте відтепер.'}
            </DialogDescription>
          </DialogHeader>

          <FormField
            label="Ім’я"
            htmlFor={ids.name}
            hint="Як у тексті сцени: за ним Gemini знаходить репліки й дії персонажа."
            error={shownError('name')}
          >
            <input
              {...fieldProps('name')}
              maxLength={CHARACTER_NAME_MAX_LENGTH}
              placeholder={character ? undefined : 'Maya'}
              className="h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30"
            />
          </FormField>

          <FormField
            label="Зовнішність"
            htmlFor={ids.look}
            hint="Вік, волосся, очі, статура. Англійською, як і весь промпт дубля."
            error={shownError('look')}
          >
            <Textarea
              {...fieldProps('look')}
              rows={2}
              maxLength={CHARACTER_DESCRIPTION_MAX_LENGTH}
              placeholder={character ? undefined : '28, long dark wavy hair, brown eyes'}
            />
          </FormField>

          <FormField
            label="Одяг"
            htmlFor={ids.outfit}
            hint="Типовий образ. Якщо в сцені він інший, Gemini зазначить це в кадрі."
            error={shownError('outfit')}
          >
            <Textarea
              {...fieldProps('outfit')}
              rows={2}
              maxLength={CHARACTER_DESCRIPTION_MAX_LENGTH}
              placeholder={character ? undefined : 'red silk slip dress'}
            />
          </FormField>

          {serverError && (
            <p role="alert" className="rounded-lg bg-alert-soft p-3 text-sm text-alert">
              {serverError}
            </p>
          )}

          <DialogFooter className="-mx-5 -mb-5 border-t border-rule bg-sheet/50 px-5 py-4 sm:-mx-6 sm:-mb-6 sm:px-6">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Скасувати
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Зберігаю…' : character ? 'Зберегти' : 'Додати персонажа'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
