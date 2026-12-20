import type { LlmAttempt } from '@storyboard/shared'
import { cn } from '@/lib/utils'
import { formatResponse } from '@/lib/formatResponse'

/** "Відповідь за 4 с": whole seconds, at least 1. */
export function attemptSeconds(attempt: Pick<LlmAttempt, 'durationMilliseconds'>): number {
  return Math.max(1, Math.round(attempt.durationMilliseconds / 1000))
}

/** Problems the code found in one LLM answer, as a red-dotted list. */
export function IssueList({ issues, className }: { issues: string[]; className?: string }) {
  return (
    <ul className={cn('flex flex-col gap-1 text-sm', className)}>
      {issues.map((issue, index) => (
        <li key={index} className="flex gap-2">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-alert" aria-hidden="true" />
          {issue}
        </li>
      ))}
    </ul>
  )
}

/** The raw LLM answer, folded away. */
export function RawResponse({
  summary,
  text,
  className,
}: {
  summary: string
  text: string
  className?: string
}) {
  return (
    <details className={className}>
      <summary className="cursor-pointer font-medium">{summary}</summary>
      <pre className="mt-3 max-h-[420px] overflow-auto overscroll-contain rounded-lg bg-sheet p-3 text-[13px] leading-relaxed">
        <code>{formatResponse(text)}</code>
      </pre>
    </details>
  )
}
