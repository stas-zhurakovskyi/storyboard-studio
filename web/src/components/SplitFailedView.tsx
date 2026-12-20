import { type Character, type Scene, MAX_SPLIT_ATTEMPTS, issueToUserText } from '@storyboard/shared'
import { RawResponse } from '@/components/LlmAttemptParts'
import { PageTitle } from '@/components/PageText'
import { Button } from '@/components/ui/button'
import { failureAdvice, isSceneIssue } from '@/lib/failureAdvice'

interface SplitFailedViewProps {
  scene: Scene
  characters: Character[]
  retrying: boolean
  onRetry: () => void
  onEditText: () => void
}

/** The LLM could not produce valid shots (or could not be reached): what happened, what to press. */
export function SplitFailedView({
  scene,
  characters,
  retrying,
  onRetry,
  onEditText,
}: SplitFailedViewProps) {
  const failure = scene.failure
  const lastAnswer = [...scene.llmAttempts]
    .reverse()
    .find((attempt) => attempt.rawResponse !== null)
  const isValidation = failure?.kind === 'validation'
  const advice = isValidation ? failureAdvice(failure.issues) : []
  // Gemini did its part; what is left can be fixed only in the scene or the character list.
  const isSceneProblem =
    isValidation && failure.issues.length > 0 && failure.issues.every(isSceneIssue)

  const grouped = new Map<string, string[]>()
  for (const issue of failure?.issues ?? []) {
    const key = issue.shotNumber === null ? 'Уся сцена' : `Кадр ${issue.shotNumber}`
    // The shot number is already the row label.
    const text = issueToUserText(issue, characters, { withShotPrefix: false })
    const texts = grouped.get(key)
    if (texts) texts.push(text)
    else grouped.set(key, [text])
  }

  return (
    <section className="mx-auto flex max-w-[860px] flex-col gap-8 px-4 py-8 sm:px-6 lg:py-12">
      <div className="flex flex-col gap-3">
        <PageTitle>
          {isSceneProblem
            ? 'Сцену треба виправити'
            : isValidation
              ? 'Gemini не зміг правильно розбити сцену'
              : failure?.kind === 'interrupted'
                ? 'Розбиття перервалося'
                : 'Не вдалося зв’язатися з Gemini'}
        </PageTitle>
        <p className="max-w-[64ch] text-graphite">
          {isSceneProblem
            ? `Gemini розбив сцену ${MAX_SPLIT_ATTEMPTS} рази, але код щоразу знаходив проблему в самому тексті: її не виправить жодна відповідь Gemini. Кадри не потрапили в розкадровку, текст сцени збережено.`
            : isValidation
              ? `Після ${MAX_SPLIT_ATTEMPTS} спроб у відповіді лишилися проблеми, тому кадри не потрапили в розкадровку. Текст сцени збережено.`
              : failure?.message}
        </p>
      </div>

      {isValidation && grouped.size > 0 && (
        <div className="rounded-xl bg-alert-soft p-5">
          <h2 className="font-semibold text-alert">Що не пройшло перевірку</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {[...grouped].map(([label, texts]) => (
              <li key={label} className="flex gap-3">
                <span className="w-20 shrink-0 font-slate text-xl leading-tight font-semibold tabular">
                  {label}
                </span>
                <div className="flex flex-col gap-1">
                  {texts.map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {advice.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold">Що можна зробити</h2>
          <ul className="flex max-w-[64ch] list-disc flex-col gap-1.5 pl-5 text-graphite">
            {advice.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      )}

      {/* After a failed check the same text fails the same way, so editing is the only way on.
          A lost connection or an interrupted split says nothing about the text: retry first. */}
      <div className="flex flex-wrap gap-2">
        {isValidation ? (
          <Button size="lg" onClick={onEditText}>
            Змінити текст сцени
          </Button>
        ) : (
          <>
            <Button size="lg" onClick={onRetry} disabled={retrying}>
              {retrying ? 'Запускаю…' : 'Спробувати ще раз'}
            </Button>
            <Button variant="outline" onClick={onEditText} disabled={retrying}>
              Змінити текст сцени
            </Button>
          </>
        )}
      </div>

      {lastAnswer?.rawResponse && (
        <RawResponse
          summary={`Відповідь Gemini, спроба ${lastAnswer.attemptNumber}`}
          text={lastAnswer.rawResponse}
          className="rounded-xl border border-rule p-4"
        />
      )}
    </section>
  )
}
