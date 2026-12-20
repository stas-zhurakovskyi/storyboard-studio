import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon, XIcon } from 'lucide-react'
import { DeleteSceneDialog } from '@/components/DeleteSceneDialog'
import { RouteLink } from '@/components/RouteLink'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { type SceneTab, type SceneTabState, tabAfterClosing } from '@/lib/board'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'

const STATE_DOT: Record<SceneTabState, string> = {
  splitting: 'bg-live pulse-dot',
  working: 'bg-live pulse-dot',
  failed: 'bg-alert',
  error: 'bg-alert',
  done: 'bg-ink',
  waiting: 'bg-paper ring-1 ring-inset ring-graphite',
}

export const SCENE_STATE_LABEL: Record<SceneTabState, string> = {
  splitting: 'розбивається на кадри',
  working: 'генеруються дублі',
  failed: 'не вдалося розбити',
  error: 'є помилки генерації',
  done: 'усі кадри у сцені',
  waiting: 'чекає на вас',
}

export function SceneStateDot({ state }: { state: SceneTabState }) {
  return (
    <span className={cn('size-2 shrink-0 rounded-full', STATE_DOT[state])} aria-hidden="true" />
  )
}

interface SceneTabsProps {
  tabs: SceneTab[]
  /** Scene of the current screen (board or animatic), or null on "Нова сцена". */
  currentSceneId: string | null
  newSceneActive: boolean
}

interface HiddenTabs {
  overflowing: boolean
  before: number
  after: number
}

/**
 * Scenes as tabs next to the app name, as in a browser: they start at the logo, shrink when room
 * runs out, and past their minimum width the strip scrolls, with arrows that say how many tabs
 * are out of view. "+ Нова сцена" stays pinned after the strip. Links, not an ARIA tablist:
 * every tab is its own page with an address.
 */
export const SceneTabs = memo(function SceneTabs({
  tabs,
  currentSceneId,
  newSceneActive,
}: SceneTabsProps) {
  const listRef = useRef<HTMLUListElement>(null)
  const reducedMotion = useReducedMotion()
  const [hidden, setHidden] = useState<HiddenTabs>({ overflowing: false, before: 0, after: 0 })
  /** The tab whose close button was pressed, with the tab to land on, chosen at that moment. */
  const [closing, setClosing] = useState<{ tab: SceneTab; neighbourId: string | null } | null>(null)

  const measure = useCallback(() => {
    const list = listRef.current
    if (!list) return
    const box = list.getBoundingClientRect()
    let before = 0
    let after = 0
    for (const item of list.children) {
      const rect = item.getBoundingClientRect()
      if (rect.left < box.left - 1) before++
      else if (rect.right > box.right + 1) after++
    }
    const overflowing = list.scrollWidth > list.clientWidth + 1
    setHidden((previous) =>
      previous.overflowing === overflowing && previous.before === before && previous.after === after
        ? previous
        : { overflowing, before, after },
    )
  }, [])

  // The strip narrows when the arrows appear or the web fonts load: keep the open tab in view
  // and re-count what is hidden.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const observer = new ResizeObserver(() => {
      revealCurrentTab(list)
      measure()
    })
    observer.observe(list)
    return () => observer.disconnect()
  }, [measure])

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    revealCurrentTab(list)
    measure()
  }, [measure, currentSceneId, tabs.length])

  // A mouse wheel scrolls vertically; over an overflowing strip it should move the tabs.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      if (list.scrollWidth <= list.clientWidth) return
      event.preventDefault()
      list.scrollLeft += event.deltaY
    }
    list.addEventListener('wheel', onWheel, { passive: false })
    return () => list.removeEventListener('wheel', onWheel)
  }, [])

  const scrollBy = (direction: -1 | 1) => {
    const list = listRef.current
    if (!list) return
    list.scrollBy({
      left: direction * list.clientWidth * 0.75,
      behavior: reducedMotion ? 'auto' : 'smooth',
    })
  }

  const afterDeleted = (tabId: string, neighbourId: string | null) => {
    setClosing(null)
    if (tabId === currentSceneId) {
      // Replace, so "Back" does not lead to the deleted scene.
      navigate(neighbourId ? { name: 'scene', sceneId: neighbourId } : { name: 'new' }, {
        replace: true,
      })
      return
    }
    // The close button is gone: hand keyboard focus to the neighbour, as a browser does.
    requestAnimationFrame(() => {
      const target = neighbourId
        ? listRef.current?.querySelector<HTMLElement>(`[data-tab-id="${neighbourId}"] a`)
        : document.querySelector<HTMLElement>('[data-new-scene-tab]')
      target?.focus()
    })
  }

  const fadeStart = hidden.before > 0 ? 'transparent' : 'black'
  const fadeEnd = hidden.after > 0 ? 'transparent' : 'black'
  const fade = `linear-gradient(to right, ${fadeStart}, black 1.5rem, black calc(100% - 1.5rem), ${fadeEnd})`

  return (
    <nav aria-label="Сцени" className="-mb-px flex min-w-0 flex-1 items-end gap-1">
      {/* Both arrows while the strip overflows, so its width stays put as it scrolls. */}
      {hidden.overflowing && (
        <ScrollButton direction={-1} count={hidden.before} onClick={() => scrollBy(-1)} />
      )}
      <ul
        ref={listRef}
        onScroll={measure}
        style={{ maskImage: fade }}
        className="flex min-w-0 [scrollbar-width:none] items-end gap-1 overflow-x-auto overscroll-x-contain"
      >
        {tabs.map((tab) => {
          const active = tab.id === currentSceneId
          return (
            <li
              key={tab.id}
              data-tab-id={tab.id}
              className={cn(
                'group relative flex h-9 max-w-56 shrink items-center rounded-t-lg border border-b-0 text-sm',
                // Open tab: page colour (it opens into the page below) and a blue top edge.
                // Others: a filled chip with an outline, so they read as tabs, not loose text.
                // The open tab keeps room for its heading when the others squeeze.
                active
                  ? 'min-w-48 border-rule bg-paper font-semibold text-ink before:pointer-events-none before:absolute before:-inset-x-px before:-top-px before:h-3 before:rounded-t-lg before:border-t-2 before:border-live'
                  : 'min-w-32 border-rule/80 bg-rule/45 text-graphite hover:bg-rule/75 hover:text-ink',
              )}
            >
              <RouteLink
                to={{ name: 'scene', sceneId: tab.id }}
                aria-current={active ? 'page' : undefined}
                title={tab.heading}
                className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-t-lg pr-1 pl-3 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-live focus-visible:ring-inset"
              >
                <SceneStateDot state={tab.state} />
                <span className="min-w-0 truncate">{tab.heading}</span>
                {tab.totalShots > 0 && (
                  <span className="shrink-0 text-xs text-graphite tabular" aria-hidden="true">
                    {tab.pickedShots}/{tab.totalShots}
                  </span>
                )}
                <span className="sr-only">
                  , {SCENE_STATE_LABEL[tab.state]}
                  {tab.totalShots > 0 && `, ${tab.pickedShots} з ${tab.totalShots} у сцені`}
                </span>
              </RouteLink>
              {/* Always there on the open tab; on others it shows on hover, as in a browser. */}
              <button
                type="button"
                onClick={() => setClosing({ tab, neighbourId: tabAfterClosing(tabs, tab.id) })}
                aria-label={`Закрити вкладку й видалити сцену «${tab.heading}»`}
                title="Закрити й видалити сцену"
                className={cn(
                  'mr-1.5 grid size-5 shrink-0 place-items-center rounded text-graphite outline-none hover:bg-rule hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-live pointer-coarse:opacity-100',
                  !active && 'opacity-0 group-hover:opacity-100',
                )}
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      {hidden.overflowing && (
        <ScrollButton direction={1} count={hidden.after} onClick={() => scrollBy(1)} />
      )}
      <RouteLink
        to={{ name: 'new' }}
        aria-current={newSceneActive ? 'page' : undefined}
        title="Нова сцена"
        data-new-scene-tab=""
        className={cn(
          'relative flex h-9 shrink-0 items-center gap-1.5 rounded-t-lg border border-b-0 px-3 text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-live focus-visible:ring-inset',
          newSceneActive
            ? 'border-rule bg-paper font-semibold text-ink before:pointer-events-none before:absolute before:-inset-x-px before:-top-px before:h-3 before:rounded-t-lg before:border-t-2 before:border-live'
            : 'border-transparent text-graphite hover:bg-rule/45 hover:text-ink',
        )}
      >
        <PlusIcon className="size-4" aria-hidden="true" />
        {/* On a phone the "+" alone keeps room for the scene tabs. */}
        <span className="sr-only sm:not-sr-only">Нова сцена</span>
      </RouteLink>
      {closing && (
        <DeleteSceneDialog
          tab={closing.tab}
          onCancel={() => setClosing(null)}
          onDeleted={() => afterDeleted(closing.tab.id, closing.neighbourId)}
        />
      )}
    </nav>
  )
})

function revealCurrentTab(list: HTMLElement): void {
  // The whole tab, close button included, not just its link.
  list
    .querySelector('[aria-current="page"]')
    ?.closest('li')
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/**
 * Shows that the strip scrolls and how many tabs are past the edge. Mouse help only: keyboard
 * focus scrolls the strip by itself, so the button stays out of the Tab order.
 */
function ScrollButton({
  direction,
  count,
  onClick,
}: {
  direction: -1 | 1
  count: number
  onClick: () => void
}) {
  const Icon = direction === -1 ? ChevronLeftIcon : ChevronRightIcon
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      disabled={count === 0}
      onClick={onClick}
      title={count > 0 ? `${direction === -1 ? 'Ліворуч' : 'Праворуч'} ще ${count}` : undefined}
      className={cn(
        'mb-1 flex h-7 min-w-11 shrink-0 items-center justify-center gap-0.5 rounded-md px-1.5 text-xs font-medium text-graphite tabular enabled:hover:bg-rule/60 enabled:hover:text-ink disabled:opacity-35',
        direction === 1 && 'flex-row-reverse',
      )}
    >
      <Icon className="size-4" />
      {count > 0 && count}
    </button>
  )
}
