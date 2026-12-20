import { type Character, type Scene, issueToUserText } from '@storyboard/shared'
import { IssueList, RawResponse, attemptSeconds } from '@/components/LlmAttemptParts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/** How the LLM split this scene: every attempt, what the code rejected, and the raw answers. */
export function LlmLogDialog({
  scene,
  characters,
  onClose,
}: {
  scene: Scene
  characters: Character[]
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain p-5 sm:max-w-[640px] sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-slate text-3xl leading-none font-semibold">
            Як Gemini розбив сцену
          </DialogTitle>
          <DialogDescription className="text-graphite">
            Кожну відповідь перевіряє код. Якщо щось не так, помилки повертаються в Gemini на
            виправлення.
          </DialogDescription>
        </DialogHeader>
        <ol className="flex flex-col gap-4">
          {scene.llmAttempts.map((attempt) => (
            <li key={attempt.attemptNumber} className="rounded-xl border border-rule p-4">
              <p className="font-medium">
                Спроба {attempt.attemptNumber} ·{' '}
                <span className="text-graphite tabular">{attemptSeconds(attempt)}&nbsp;с</span>
              </p>
              {attempt.providerError ? (
                <p className="mt-1 text-sm text-alert">
                  Gemini не відповів: {attempt.providerError}
                </p>
              ) : attempt.issues.length === 0 ? (
                <p className="mt-1 text-sm text-graphite">Пройшла перевірку</p>
              ) : (
                <IssueList
                  className="mt-2"
                  issues={attempt.issues.map((issue) => issueToUserText(issue, characters))}
                />
              )}
              {attempt.rawResponse && (
                <RawResponse
                  summary="Відповідь Gemini"
                  text={attempt.rawResponse}
                  className="mt-3 text-sm"
                />
              )}
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  )
}
