import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** The large slate-style screen heading. Focusable so route changes can move focus to it. */
export function PageTitle({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <h1
      tabIndex={-1}
      className={cn(
        'font-slate text-[clamp(32px,5vw,48px)] leading-[1.05] font-semibold [text-wrap:balance] outline-none',
        className,
      )}
    >
      {children}
    </h1>
  )
}

/** A whole-screen message: what happened and one way forward. */
export function MessagePage({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action: ReactNode
}) {
  return (
    <div className="mx-auto flex max-w-[640px] flex-col items-start gap-4 px-6 py-12">
      <PageTitle className="text-4xl">{title}</PageTitle>
      <p className="text-graphite">{children}</p>
      {action}
    </div>
  )
}
