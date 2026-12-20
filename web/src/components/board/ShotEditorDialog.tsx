import { useId, useState } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import {
  type Character,
  type EditShotRequest,
  type Shot,
  type ShotSize,
  ALLOWED_SHOT_DURATIONS,
  SHOT_LOCKED_MESSAGE,
  SHOT_SETTING_MAX_LENGTH,
  SHOT_SIZES,
  SHOT_VISUAL_NOTES_MAX_LENGTH,
  countWords,
  editShotRequestSchema,
  issueToUserText,
  maxWordCountForDuration,
  validateShotContent,
  wordsUk,
} from '@storyboard/shared'
import { FormField } from '@/components/FormField'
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
import { SHOT_SIZE_LABELS } from './labels'
import { LINE_LIMIT_HINT, lineTooLongHint } from '@/lib/lineLimit'

interface ShotEditorDialogProps {
  shot: Shot
  characters: Character[]
  /** A take of this shot started (e.g. from another tab) while the editor was open. */
  locked: boolean
  saving: boolean
  serverError: string | null
  onSave: (changes: EditShotRequest) => void
  onClose: () => void
}

/** Edit every field Gemini filled in, with the same rules the server applies. */
export function ShotEditorDialog({
  shot,
  characters,
  locked,
  saving,
  serverError,
  onSave,
  onClose,
}: ShotEditorDialogProps) {
  const [action, setAction] = useState(shot.action)
  const [speaker, setSpeaker] = useState(shot.line?.speaker ?? '')
  const [lineText, setLineText] = useState(shot.line?.text ?? '')
  const [duration, setDuration] = useState(shot.duration)
  const [shotSize, setShotSize] = useState<ShotSize>(shot.shotSize)
  const [setting, setSetting] = useState(shot.setting)
  const [visualNotes, setVisualNotes] = useState(shot.visualNotes)
  const ids = {
    action: useId(),
    setting: useId(),
    visualNotes: useId(),
    speaker: useId(),
    line: useId(),
    lineHint: useId(),
    actionError: useId(),
  }

  const line = speaker ? { speaker, text: lineText.trim() } : null
  const changes: EditShotRequest = {
    action: action.trim(),
    line,
    duration,
    shotSize,
    setting: setting.trim(),
    visualNotes: visualNotes.trim(),
  }
  const wordCount = countWords(lineText)
  const maxWordCount = maxWordCountForDuration(duration)

  // The same request schema and shot rules the server applies, with their texts from shared.
  const parsed = editShotRequestSchema.safeParse(changes)
  const schemaError = (field: keyof EditShotRequest) =>
    parsed.success
      ? null
      : (parsed.error.issues.find((issue) => issue.path[0] === field)?.message ?? null)
  const actionError = schemaError('action')
  const settingError = schemaError('setting')
  const visualNotesError = schemaError('visualNotes')
  let lineError = schemaError('line')
  if (!lineError && line) {
    const [issue] = validateShotContent(
      { duration, characters: shot.characters, line },
      characters,
      null,
    )
    lineError =
      issue?.code === 'line_too_long'
        ? lineTooLongHint(wordCount, duration)
        : issue
          ? issueToUserText(issue, characters)
          : null
  }
  const canSave =
    !actionError && !settingError && !visualNotesError && !lineError && !saving && !locked
  const speakerOffScreen = speaker !== '' && !shot.characters.includes(speaker)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-5 sm:max-w-[560px] sm:p-6 [&>[data-slot=dialog-close]]:top-4 [&>[data-slot=dialog-close]]:right-4 sm:[&>[data-slot=dialog-close]]:top-5 sm:[&>[data-slot=dialog-close]]:right-5">
        <form
          className="flex flex-col gap-3.5"
          onSubmit={(event) => {
            event.preventDefault()
            if (canSave) onSave(changes)
          }}
        >
          {/* Title over a one-line note; right padding keeps the text clear of the close button. */}
          <DialogHeader className="gap-1.5 pr-10">
            <DialogTitle className="font-slate text-3xl leading-none font-semibold">
              Кадр {shot.number}
            </DialogTitle>
            <DialogDescription className="text-sm text-balance text-graphite">
              Зміни підуть у нові дублі, готові лишаться як є.
              {shot.editedAt && ` Востаннє змінено ${formatEditedAt(shot.editedAt)}.`}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.action} className="text-sm font-medium">
              Дія в кадрі
            </label>
            <Textarea
              id={ids.action}
              value={action}
              onChange={(event) => setAction(event.target.value)}
              rows={3}
              autoComplete="off"
              aria-invalid={actionError ? true : undefined}
              aria-describedby={actionError ? ids.actionError : undefined}
              className="text-base"
            />
            {actionError && (
              <p id={ids.actionError} className="text-xs text-alert">
                {actionError}
              </p>
            )}
          </div>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">План</legend>
            <div className="flex flex-wrap gap-2">
              {SHOT_SIZES.map((size) => (
                <ChoiceChip
                  key={size}
                  name="shotSize"
                  checked={shotSize === size}
                  onChange={() => setShotSize(size)}
                  className="px-3"
                >
                  {SHOT_SIZE_LABELS[size]}
                </ChoiceChip>
              ))}
            </div>
          </fieldset>

          <FormField
            label="Місце, час і світло"
            htmlFor={ids.setting}
            hint="Англійською, як і дія."
            error={settingError}
          >
            <Textarea
              id={ids.setting}
              value={setting}
              onChange={(event) => setSetting(event.target.value)}
              rows={1}
              maxLength={SHOT_SETTING_MAX_LENGTH}
              autoComplete="off"
              aria-invalid={settingError ? true : undefined}
              aria-describedby={`${ids.setting}-hint`}
              className="min-h-11 text-base"
            />
          </FormField>

          <FormField
            label="Зміни у вигляді"
            htmlFor={ids.visualNotes}
            hint="Що в цьому кадрі інакше, ніж у довіднику персонажів: одяг, зачіска, грим, травма. Іде в промпт дубля поверх опису з довідника, лише для цього кадру; довідник не змінюється. Порожньо — як у довіднику."
            error={visualNotesError}
          >
            <Textarea
              id={ids.visualNotes}
              value={visualNotes}
              onChange={(event) => setVisualNotes(event.target.value)}
              rows={1}
              maxLength={SHOT_VISUAL_NOTES_MAX_LENGTH}
              placeholder="Maya wears Claire's grey jacket"
              autoComplete="off"
              aria-invalid={visualNotesError ? true : undefined}
              aria-describedby={`${ids.visualNotes}-hint`}
              className="min-h-11 text-base"
            />
          </FormField>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Тривалість</legend>
            <div className="flex flex-wrap gap-2">
              {ALLOWED_SHOT_DURATIONS.map((seconds) => (
                <ChoiceChip
                  key={seconds}
                  name="duration"
                  checked={duration === seconds}
                  onChange={() => setDuration(seconds)}
                  className="w-12 tabular"
                >
                  {seconds}&nbsp;с
                </ChoiceChip>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={ids.speaker} className="text-sm font-medium">
                  Хто говорить
                </label>
                {/* Native select for the system picker; own chevron so it gets the same inset as the text. */}
                <div className="relative">
                  <select
                    id={ids.speaker}
                    value={speaker}
                    onChange={(event) => setSpeaker(event.target.value)}
                    className="h-11 w-full min-w-52 appearance-none rounded-lg border border-input bg-transparent pr-10 pl-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&>option]:bg-paper [&>option]:text-ink"
                  >
                    <option value="">Без репліки</option>
                    {characters.map((character) => (
                      <option key={character.id} value={character.id}>
                        {character.name}
                        {shot.characters.includes(character.id) ? '' : ' (за кадром)'}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon
                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-graphite"
                    aria-hidden="true"
                  />
                </div>
              </div>
              {speaker && (
                <p
                  className={`ml-auto pb-1 text-xs font-medium tabular ${wordCount > maxWordCount ? 'text-alert' : 'text-graphite'}`}
                >
                  {wordCount} / {wordsUk(maxWordCount)}
                </p>
              )}
            </div>
            {speaker && (
              <>
                <label htmlFor={ids.line} className="sr-only">
                  Репліка
                </label>
                <Textarea
                  id={ids.line}
                  value={lineText}
                  onChange={(event) => setLineText(event.target.value)}
                  rows={3}
                  autoComplete="off"
                  aria-invalid={lineError ? true : undefined}
                  aria-describedby={ids.lineHint}
                  className="font-script text-base"
                />
                <p
                  id={ids.lineHint}
                  className={`text-xs ${lineError ? 'text-alert' : 'text-graphite'}`}
                >
                  {lineError ??
                    `${LINE_LIMIT_HINT}${speakerOffScreen ? ' Мовця немає в кадрі: репліка звучатиме за кадром.' : ''}`}
                </p>
              </>
            )}
          </div>

          {locked && (
            <p role="status" className="rounded-lg bg-sheet p-3 text-sm">
              {SHOT_LOCKED_MESSAGE}
            </p>
          )}
          {serverError && !locked && (
            <p role="alert" className="rounded-lg bg-alert-soft p-3 text-sm text-alert">
              {serverError}
            </p>
          )}

          <DialogFooter className="-mx-5 -mb-5 border-t border-rule bg-sheet/50 px-5 py-4 sm:-mx-6 sm:-mb-6 sm:px-6">
            <Button type="button" variant="outline" onClick={onClose}>
              Скасувати
            </Button>
            <Button type="submit" disabled={!canSave}>
              {saving ? 'Зберігаю…' : 'Зберегти кадр'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** One option of a radio group drawn as a chip: the native input keeps keyboard and screen readers. */
function ChoiceChip({
  name,
  checked,
  onChange,
  className,
  children,
}: {
  name: string
  checked: boolean
  onChange: () => void
  className: string
  children: React.ReactNode
}) {
  return (
    <label className="relative">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        className={`flex h-9 cursor-pointer items-center justify-center rounded-lg border border-rule text-sm font-medium peer-checked:border-ink peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-2 peer-focus-visible:outline-live ${className}`}
      >
        {children}
      </span>
    </label>
  )
}

const EDITED_AT_FORMAT = new Intl.DateTimeFormat('uk', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
})

function formatEditedAt(iso: string): string {
  return EDITED_AT_FORMAT.format(new Date(iso))
}
