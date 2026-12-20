import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface DisabledReasonProps {
  /** Why the button is disabled; undefined while it is enabled (no tooltip then). */
  reason: string | undefined
  /** Layout of the wrapper, e.g. `flex flex-1` when the button stretches. */
  className?: string
  children: ReactElement
}

/**
 * A disabled button gets no hover and no focus, so the tooltip with the reason hangs on a wrapper.
 * The wrapper is always there, so enabling or disabling the button never shifts the layout.
 */
export function DisabledReason({ reason, className, children }: DisabledReasonProps) {
  return (
    <Tooltip disabled={!reason}>
      <TooltipTrigger render={<span className={className} />}>{children}</TooltipTrigger>
      <TooltipContent className="max-w-60 text-balance">{reason}</TooltipContent>
    </Tooltip>
  )
}
