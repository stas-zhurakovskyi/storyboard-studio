import type { AnchorHTMLAttributes } from 'react'
import { type Route, navigate, routePath } from '@/lib/router'

interface RouteLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: Route
  hash?: string
}

/**
 * A real link to an in-app screen: a plain click navigates without a reload, while Cmd/Ctrl/
 * Shift-click and middle-click keep their browser meaning (new tab, new window).
 */
export function RouteLink({ to, hash, onClick, ...props }: RouteLinkProps) {
  return (
    <a
      href={routePath(to) + (hash ? `#${hash}` : '')}
      onClick={(event) => {
        onClick?.(event)
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return
        }
        event.preventDefault()
        navigate(to, { hash })
      }}
      {...props}
    />
  )
}
