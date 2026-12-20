import type { ReactNode } from 'react'

/**
 * Label, control and one line under it: the error when there is one, the hint otherwise.
 * The control points at the line with aria-describedby={`${htmlFor}-hint`}.
 */
export function FormField({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string
  htmlFor: string
  hint: string
  error: string | null
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      <p id={`${htmlFor}-hint`} className={`text-xs ${error ? 'text-alert' : 'text-graphite'}`}>
        {error ?? hint}
      </p>
    </div>
  )
}
