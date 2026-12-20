import { memo } from 'react'
import type { ConnectionStatus } from '@/api/useBoard'
import { RouteLink } from '@/components/RouteLink'
import { SceneTabs } from '@/components/SceneTabs'
import { type SceneTab, sameSceneTabs } from '@/lib/board'

interface AppBarProps {
  sceneTabs: SceneTab[]
  currentSceneId: string | null
  newSceneActive: boolean
  connection: ConnectionStatus
}

/**
 * Memoized with a content check: the tabs are rebuilt on every take event, but they only change
 * when a scene's state, heading or count does.
 */
export const AppBar = memo(function AppBar({
  sceneTabs,
  currentSceneId,
  newSceneActive,
  connection,
}: AppBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-sheet/95 backdrop-blur">
      {/* One row, as in a browser: the app mark, then the scene tabs sitting on the bottom rule. */}
      <div className="mx-auto flex h-12 max-w-[1240px] items-end gap-2 px-2 sm:gap-4 sm:px-6">
        <RouteLink
          to={{ name: 'home' }}
          className="relative flex h-9 shrink-0 items-center gap-2 rounded-md px-1 font-slate text-lg leading-none font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-live"
        >
          <img src="/logo.svg" alt="" width={24} height={24} className="size-6" />
          <span className="sr-only lg:not-sr-only">Storyboard Studio</span>
        </RouteLink>
        {sceneTabs.length > 0 && (
          <SceneTabs
            tabs={sceneTabs}
            currentSceneId={currentSceneId}
            newSceneActive={newSceneActive}
          />
        )}
        {/* Always mounted, so screen readers hear the message when it appears. */}
        <p
          className="ml-auto flex h-9 shrink-0 items-center gap-2 text-xs text-alert"
          role="status"
        >
          {connection === 'reconnecting' && (
            <>
              <span className="size-2 pulse-dot rounded-full bg-alert" aria-hidden="true" />
              <span className="hidden md:inline">Немає зв’язку із сервером, перепідключаюся…</span>
              <span className="md:hidden">Немає зв’язку</span>
            </>
          )}
        </p>
      </div>
    </header>
  )
}, sameAppBarProps)

function sameAppBarProps(previous: AppBarProps, next: AppBarProps): boolean {
  return (
    previous.currentSceneId === next.currentSceneId &&
    previous.newSceneActive === next.newSceneActive &&
    previous.connection === next.connection &&
    sameSceneTabs(previous.sceneTabs, next.sceneTabs)
  )
}
