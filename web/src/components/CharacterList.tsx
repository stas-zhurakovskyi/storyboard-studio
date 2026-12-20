import { useState } from 'react'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import {
  type Character,
  type CreateCharacterRequest,
  CHARACTERS_FULL_MESSAGE,
  CHARACTERS_MAX_COUNT,
  characterDeleteBlocker,
} from '@storyboard/shared'
import { useBoardState, useCharacterActions } from '@/api/useBoard'
import { CharacterDialog } from '@/components/CharacterDialog'
import { DeleteCharacterDialog } from '@/components/DeleteCharacterDialog'
import { DisabledReason } from '@/components/DisabledReason'
import { errorMessage } from '@/components/Notices'
import { characterSwatch } from '@/lib/board'

/** The cast Gemini may use, with adding, editing and deleting (the composer's side column). */
export function CharacterList({ characters }: { characters: Character[] }) {
  const { createCharacter, editCharacter } = useCharacterActions()
  // undefined: closed; null: a new character.
  const [editing, setEditing] = useState<Character | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<Character | null>(null)
  const board = useBoardState().data
  const mutation = editing ? editCharacter : createCharacter
  const full = characters.length >= CHARACTERS_MAX_COUNT

  const open = (character: Character | null) => {
    createCharacter.reset()
    editCharacter.reset()
    setEditing(character)
  }
  const save = (fields: CreateCharacterRequest) => {
    const close = { onSuccess: () => setEditing(undefined) }
    if (editing) editCharacter.mutate({ characterId: editing.id, changes: fields }, close)
    else createCharacter.mutate(fields, close)
  }

  return (
    <div>
      <h2 className="text-lg font-semibold">Персонажі в системі</h2>
      {/* One line per part of the card below: what Gemini and the take prompt do with it. */}
      <ul className="mt-2 flex flex-col gap-1.5 text-sm text-pretty text-graphite">
        <li>
          <span className="font-medium text-ink">Ім’я</span> — за ним Gemini знаходить персонажа в
          тексті сцени. Говорити в сцені можуть лише ті, хто є в списку.
        </li>
        <li>
          <span className="font-medium text-ink">Зовнішність і одяг</span> — ідуть у промпт кожного
          дубля, тож персонаж виглядає однаково від кадру до кадру.
        </li>
        <li>
          <span className="font-medium text-ink">Решта людей</span>, як-от офіціант, з’являться
          тільки в описі дії кадру, без власних реплік.
        </li>
      </ul>
      <ul className="mt-4 flex flex-col gap-3">
        {characters.map((character) => (
          <li
            key={character.id}
            className="flex gap-3 rounded-xl border border-rule py-3 pr-2 pl-3"
          >
            <span
              className="w-2 shrink-0 rounded-full"
              style={{ background: characterSwatch(characters, character.id) }}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold break-words">{character.name}</p>
              <p className="break-words text-graphite">{character.look}</p>
              <p className="break-words text-graphite">{character.outfit}</p>
            </div>
            <div className="flex shrink-0 self-start">
              <button
                type="button"
                onClick={() => open(character)}
                aria-label={`Редагувати персонажа ${character.name}`}
                title="Редагувати"
                className={ICON_BUTTON}
              >
                <PencilIcon className="size-4" aria-hidden="true" />
              </button>
              <DeleteCharacterButton
                character={character}
                blocker={board && characterDeleteBlocker(character, board.scenes, board.shots)}
                onDelete={() => setDeleting(character)}
              />
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => open(null)}
        disabled={full}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-rule text-sm font-medium text-graphite transition-colors hover:border-ink hover:text-ink focus-visible:outline-2 focus-visible:outline-live disabled:pointer-events-none disabled:opacity-50"
      >
        <PlusIcon className="size-4" aria-hidden="true" />
        Додати персонажа
      </button>
      {full && <p className="mt-2 text-xs text-graphite">{CHARACTERS_FULL_MESSAGE}</p>}

      {editing !== undefined && (
        <CharacterDialog
          character={editing}
          characters={characters}
          saving={mutation.isPending}
          serverError={mutation.error ? errorMessage(mutation.error) : null}
          onSave={save}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && <DeleteCharacterDialog character={deleting} onClose={() => setDeleting(null)} />}
    </div>
  )
}

const ICON_BUTTON =
  'flex size-9 items-center justify-center rounded-lg text-graphite transition-colors hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:outline-live disabled:pointer-events-none disabled:opacity-40'

/** Disabled with the reason in a tooltip while a scene still uses the character. */
function DeleteCharacterButton({
  character,
  blocker,
  onDelete,
}: {
  character: Character
  blocker: string | undefined
  onDelete: () => void
}) {
  return (
    <DisabledReason reason={blocker} className="flex">
      <button
        type="button"
        onClick={onDelete}
        disabled={blocker !== undefined}
        aria-label={`Видалити персонажа ${character.name}`}
        title={blocker ? undefined : 'Видалити'}
        className={ICON_BUTTON}
      >
        <Trash2Icon className="size-4" aria-hidden="true" />
      </button>
    </DisabledReason>
  )
}
