import { useId, useRef, useState } from 'react'
import {
  type Character,
  SAMPLE_SCENE_TEXT,
  SHOT_DURATION_MAX_SECONDS,
  SHOT_DURATION_MIN_SECONDS,
  countWords,
  createSceneRequestSchema,
  pluralUk,
  wordsUk,
} from '@storyboard/shared'
import { CharacterList } from '@/components/CharacterList'
import { PageTitle } from '@/components/PageText'
import { Button } from '@/components/ui/button'

interface SceneComposerProps {
  characters: Character[]
  /** How many takes generate at once (from the server's queue). */
  generationConcurrency: number
  initialText?: string
  title: string
  description: string
  submitLabel: string
  pending: boolean
  onSubmit: (text: string) => void
  onCancel?: () => void
}

/** Empty board: paste a scene, manage the characters the LLM may use, see what happens next. */
export function SceneComposer({
  characters,
  generationConcurrency,
  initialText = '',
  title,
  description,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: SceneComposerProps) {
  const [text, setText] = useState(initialText)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const inputId = useId()
  const errorId = useId()
  const wordCount = countWords(text)

  // The server's own request schema: same limits, same messages.
  const submit = () => {
    const parsed = createSceneRequestSchema.safeParse({ text })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Перевірте текст сцени.')
      inputRef.current?.focus()
      return
    }
    onSubmit(parsed.data.text)
  }

  return (
    <section className="mx-auto grid max-w-[1240px] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:py-12">
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <div>
          <PageTitle>{title}</PageTitle>
          <p className="mt-2 max-w-[62ch] text-graphite">{description}</p>
        </div>
        <label htmlFor={inputId} className="sr-only">
          Текст сцени
        </label>
        <textarea
          ref={inputRef}
          id={inputId}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setError(null)
          }}
          rows={16}
          autoComplete="off"
          spellCheck={false}
          placeholder="INT. ROOFTOP RESTAURANT — EVENING…"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-h-[320px] rounded-xl border border-rule bg-sheet p-4 font-script text-[15px] leading-relaxed outline-none focus:border-ink focus:bg-paper"
        />
        {error && (
          <p id={errorId} className="text-sm text-alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? 'Надсилаю…' : submitLabel}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setText(SAMPLE_SCENE_TEXT)
              setError(null)
            }}
          >
            Вставити приклад сцени
          </Button>
          {onCancel && (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Скасувати
            </Button>
          )}
          <p className="ml-auto text-sm text-graphite tabular">
            {wordCount > 0 ? wordsUk(wordCount) : ''}
          </p>
        </div>
      </form>

      <aside className="flex flex-col gap-8">
        <CharacterList characters={characters} />
        <div>
          <h2 className="text-lg font-semibold">Що буде далі</h2>
          <ol className="mt-4 flex flex-col gap-4">
            {[
              [
                'Кадри',
                `Gemini ділить сцену на кадри по ${SHOT_DURATION_MIN_SECONDS}–${SHOT_DURATION_MAX_SECONDS}\u00a0с, а код перевіряє тривалість, персонажів і довжину реплік.`,
              ],
              [
                'Дублі',
                `Ви запускаєте генерацію: одночасно до ${generationConcurrency} ${pluralUk(generationConcurrency, ['кадру', 'кадрів', 'кадрів'])}, решта чекає в черзі. Кожен кадр можна перегенерувати.`,
              ],
              [
                'Сцена',
                'Для кожного кадру підтверджуєте найкращий дубль і переглядаєте сцену від початку до кінця.',
              ],
            ].map(([heading, body], index) => (
              <li key={heading} className="flex gap-3">
                <span className="w-5 shrink-0 font-slate text-2xl leading-none font-semibold text-graphite tabular">
                  {index + 1}
                </span>
                <p className="text-sm">
                  <span className="font-semibold">{heading}.</span> {body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </section>
  )
}
