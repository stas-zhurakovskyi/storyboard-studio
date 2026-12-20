import { CheckIcon } from 'lucide-react'
import {
  type Character,
  type LlmAttempt,
  type Scene,
  MAX_SPLIT_ATTEMPTS,
  issueToUserText,
} from '@storyboard/shared'
import { IssueList, attemptSeconds } from '@/components/LlmAttemptParts'
import { PageTitle } from '@/components/PageText'
import { useElapsedSeconds } from '@/hooks/useNow'
import { formatTimecode } from '@/lib/timeline'

interface Step {
  key: string
  title: string
  state: 'done' | 'active' | 'failed'
  detail: string | null
  issues?: string[]
}

function callTitle(attemptNumber: number, firstTitle: string): string {
  return attemptNumber > 1
    ? `Gemini виправляє помилки (спроба ${attemptNumber} з ${MAX_SPLIT_ATTEMPTS})`
    : firstTitle
}

function stepsFor(scene: Scene, characters: Character[]): Step[] {
  const steps: Step[] = []
  scene.llmAttempts.forEach((attempt: LlmAttempt) => {
    steps.push({
      key: `call-${attempt.attemptNumber}`,
      title: callTitle(attempt.attemptNumber, 'Сцену й персонажів надіслано в Gemini'),
      state: 'done',
      detail: `Відповідь за ${attemptSeconds(attempt)}\u00a0с`,
    })
    steps.push({
      key: `check-${attempt.attemptNumber}`,
      title: 'Код перевіряє відповідь',
      state: attempt.issues.length ? 'failed' : 'done',
      detail: attempt.issues.length
        ? `Знайдено проблем: ${attempt.issues.length}. Відповідь повернуто Gemini на виправлення.`
        : 'Усі кадри пройшли перевірку',
      issues: attempt.issues.map((issue) => issueToUserText(issue, characters)),
    })
  })
  const split = scene.split
  if (split) {
    const repairing = split.attemptNumber > 1
    if (split.phase === 'calling') {
      steps.push({
        key: `call-${split.attemptNumber}`,
        title: callTitle(split.attemptNumber, 'Надсилаю сцену й персонажів у Gemini'),
        state: 'active',
        detail: repairing
          ? `Виправляє проблем: ${split.previousAttemptIssueCount}`
          : 'Зазвичай 5–30\u00a0с',
      })
    } else {
      steps.push({
        key: `check-${split.attemptNumber}`,
        title: 'Код перевіряє відповідь',
        state: 'active',
        detail: null,
      })
    }
  }
  return steps
}

/** LLM at work: every attempt and every problem the code found, live. */
export function SplitProgressView({
  scene,
  characters,
}: {
  scene: Scene
  characters: Character[]
}) {
  const elapsed = useElapsedSeconds(scene.split?.startedAt ?? null)
  const steps = stepsFor(scene, characters)

  return (
    <section className="mx-auto grid max-w-[1240px] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:py-12">
      {/* The heading comes first in the DOM (and for screen readers); CSS puts the scene text on the left. */}
      <div className="flex flex-col gap-6 lg:order-2">
        <div>
          <PageTitle>Gemini розбиває сцену на кадри</PageTitle>
          <p className="mt-2 text-graphite">
            Минуло <span className="font-medium text-ink tabular">{formatTimecode(elapsed)}</span>.
            Можна закрити вкладку або відкрити іншу сцену: розбиття йде на сервері, кадри з’являться
            тут.
          </p>
        </div>
        <ol className="flex flex-col" aria-live="polite">
          {steps.map((step, index) => (
            <li key={step.key} className="relative flex gap-4 pb-6 last:pb-0">
              {index < steps.length - 1 && (
                <span
                  className="absolute top-8 bottom-1 left-[13px] w-0.5 bg-ink"
                  aria-hidden="true"
                />
              )}
              <span className="relative shrink-0">
                {step.state === 'done' && (
                  <span className="flex size-7 items-center justify-center rounded-full bg-ink text-paper">
                    <CheckIcon className="size-4" strokeWidth={3} aria-hidden="true" />
                  </span>
                )}
                {step.state === 'failed' && (
                  <span
                    className="flex size-7 items-center justify-center rounded-full bg-alert text-sm font-bold text-paper"
                    aria-hidden="true"
                  >
                    !
                  </span>
                )}
                {step.state === 'active' && (
                  <span
                    className="block size-7 animate-spin rounded-full border-[3px] border-live-soft border-t-live"
                    aria-hidden="true"
                  />
                )}
              </span>
              <div className="pt-0.5">
                <p className="font-medium">{step.title}</p>
                {step.detail && (
                  <p
                    className={`text-sm ${step.state === 'active' ? 'text-live' : step.state === 'failed' ? 'text-alert' : 'text-graphite'}`}
                  >
                    {step.detail}
                  </p>
                )}
                {step.issues && step.issues.length > 0 && (
                  <IssueList className="mt-2" issues={step.issues} />
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="lg:order-1">
        <h2 className="text-sm font-medium text-graphite">Сцена, що обробляється</h2>
        <pre className="mt-2 max-h-[540px] overflow-auto rounded-xl bg-sheet p-4 font-script text-[14px] leading-relaxed whitespace-pre-wrap">
          {scene.text}
        </pre>
      </div>
    </section>
  )
}
