import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'new' }
  | { name: 'scene'; sceneId: string }
  | { name: 'animatic'; sceneId: string }

/** Tiny History-API router: the URL keeps the open scene and view across reloads. */
export function parseRoute(pathname: string): Route {
  const animatic = /^\/scenes\/([^/]+)\/animatic\/?$/.exec(pathname)
  if (animatic) return { name: 'animatic', sceneId: decodeURIComponent(animatic[1]!) }
  const scene = /^\/scenes\/([^/]+)\/?$/.exec(pathname)
  if (scene) return { name: 'scene', sceneId: decodeURIComponent(scene[1]!) }
  if (/^\/new\/?$/.test(pathname)) return { name: 'new' }
  return { name: 'home' }
}

export function routePath(route: Route): string {
  switch (route.name) {
    case 'home':
      return '/'
    case 'new':
      return '/new'
    case 'scene':
      return `/scenes/${encodeURIComponent(route.sceneId)}`
    case 'animatic':
      return `/scenes/${encodeURIComponent(route.sceneId)}/animatic`
  }
}

const listeners = new Set<() => void>()
window.addEventListener('popstate', () => listeners.forEach((listener) => listener()))

export function navigate(route: Route, options: { replace?: boolean; hash?: string } = {}): void {
  const url = routePath(route) + (options.hash ? `#${options.hash}` : '')
  if (options.replace) window.history.replaceState(null, '', url)
  else window.history.pushState(null, '', url)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useRoute(): Route {
  const pathname = useSyncExternalStore(subscribe, () => window.location.pathname)
  return parseRoute(pathname)
}
