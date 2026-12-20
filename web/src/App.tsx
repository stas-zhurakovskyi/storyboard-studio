import { useEffect, useMemo, useRef, useState } from 'react'
import {
  type BoardState,
  type Scene,
  SHOT_DURATION_MAX_SECONDS,
  SHOT_DURATION_MIN_SECONDS,
} from '@storyboard/shared'
import { Button, buttonVariants } from '@/components/ui/button'
import { useBoardActions, useBoardEvents, useBoardState, type BoardActions } from '@/api/useBoard'
import { AppBar } from '@/components/AppBar'
import { errorMessage, NoticesProvider, useNotices } from '@/components/Notices'
import { MessagePage } from '@/components/PageText'
import { RouteLink } from '@/components/RouteLink'
import { SceneComposer } from '@/components/SceneComposer'
import { SplitFailedView } from '@/components/SplitFailedView'
import { SplitProgressView } from '@/components/SplitProgressView'
import { AnimaticView } from '@/components/animatic/AnimaticView'
import { BoardView } from '@/components/board/BoardView'
import { buildSceneTabs, buildSceneView, scenesNewestFirst } from '@/lib/board'
import { type Route, navigate, routePath, useRoute } from '@/lib/router'

export function App() {
  return (
    <NoticesProvider>
      <Shell />
    </NoticesProvider>
  )
}

function Shell() {
  const route = useRoute()
  const board = useBoardState()
  const connection = useBoardEvents()
  const actions = useBoardActions()
  const state = board.data

  const sceneId = route.name === 'scene' || route.name === 'animatic' ? route.sceneId : null
  const sceneView = useMemo(
    () => (state && sceneId ? buildSceneView(state, sceneId) : null),
    [state, sceneId],
  )

  // "/" opens the latest scene, or the empty board when there is none.
  useEffect(() => {
    if (route.name === 'home' && state) {
      const latest = scenesNewestFirst(state.scenes)[0]
      navigate(latest ? { name: 'scene', sceneId: latest.id } : { name: 'new' }, { replace: true })
    }
  }, [route.name, state])

  usePageTitle(route, sceneView?.scene.heading ?? null)
  useFocusOnRouteChange(routePath(route))

  const sceneTabs = useMemo(() => (state ? buildSceneTabs(state) : []), [state])

  return (
    <>
      <AppBar
        sceneTabs={sceneTabs}
        currentSceneId={sceneId}
        newSceneActive={route.name === 'new'}
        connection={connection}
      />
      <main>
        {board.isPending && (
          <p className="mx-auto max-w-[1240px] px-6 py-12 text-graphite">Завантажую розкадровку…</p>
        )}
        {board.isError && (
          <MessagePage
            title="Сервер недоступний"
            action={<Button onClick={() => void board.refetch()}>Спробувати ще раз</Button>}
          >
            {errorMessage(board.error)} Запустіть{' '}
            <code className="rounded bg-sheet px-1">npm run dev</code> у корені проєкту.
          </MessagePage>
        )}
        {state && <Screen route={route} state={state} sceneView={sceneView} actions={actions} />}
      </main>
    </>
  )
}

interface ScreenProps {
  route: Route
  state: BoardState
  sceneView: ReturnType<typeof buildSceneView>
  actions: BoardActions
}

function Screen({ route, state, sceneView, actions }: ScreenProps) {
  const { notify } = useNotices()

  if (route.name === 'home') return null

  if (route.name === 'new') {
    return (
      <SceneComposer
        characters={state.characters}
        generationConcurrency={state.queue.concurrency}
        title="Нова сцена"
        description={`Вставте сцену зі сценарію. Gemini розіб’є її на кадри по ${SHOT_DURATION_MIN_SECONDS}–${SHOT_DURATION_MAX_SECONDS} секунд, а код перевірить кожен кадр, перш ніж він потрапить у розкадровку.`}
        submitLabel="Розбити на кадри"
        pending={actions.createScene.isPending}
        onCancel={state.scenes.length > 0 ? () => window.history.back() : undefined}
        onSubmit={(text) =>
          actions.createScene.mutate(text, {
            onSuccess: (scene) => navigate({ name: 'scene', sceneId: scene.id }),
            onError: (error) => notify(errorMessage(error)),
          })
        }
      />
    )
  }

  if (!sceneView) {
    return (
      <MessagePage
        title="Сцену не знайдено"
        action={
          <RouteLink to={{ name: 'home' }} className={buttonVariants()}>
            До останньої сцени
          </RouteLink>
        }
      >
        Можливо, посилання застаріло. Відкрийте останню сцену або створіть нову.
      </MessagePage>
    )
  }

  const { scene } = sceneView
  if (scene.status === 'splitting')
    return <SplitProgressView scene={scene} characters={state.characters} />
  if (scene.status === 'failed')
    return <FailedScene key={scene.id} scene={scene} state={state} actions={actions} />
  if (route.name === 'animatic')
    return <AnimaticView view={sceneView} characters={state.characters} actions={actions} />
  return <BoardView view={sceneView} state={state} actions={actions} />
}

/** Failure screen, or the scene text in the composer when the producer chooses to edit it. */
function FailedScene({
  scene,
  state,
  actions,
}: {
  scene: Scene
  state: BoardState
  actions: BoardActions
}) {
  const { notify } = useNotices()
  const [editing, setEditing] = useState(false)
  const retry = (text?: string) =>
    actions.retrySplit.mutate(
      { sceneId: scene.id, text },
      { onSuccess: () => setEditing(false), onError: (error) => notify(errorMessage(error)) },
    )

  if (editing) {
    return (
      <SceneComposer
        characters={state.characters}
        generationConcurrency={state.queue.concurrency}
        initialText={scene.text}
        title="Змінити текст сцени"
        description="Виправте текст або додайте персонажа в довідник і розбийте сцену ще раз."
        submitLabel="Розбити на кадри"
        pending={actions.retrySplit.isPending}
        onCancel={() => setEditing(false)}
        onSubmit={(text) => retry(text)}
      />
    )
  }
  return (
    <SplitFailedView
      scene={scene}
      characters={state.characters}
      retrying={actions.retrySplit.isPending}
      onRetry={() => retry()}
      onEditText={() => setEditing(true)}
    />
  )
}

const APP_TITLE = 'Storyboard Studio'

/** The tab says where you are: "Перегляд сцени · INT. ROOFTOP… · Storyboard Studio". */
function usePageTitle(route: Route, sceneHeading: string | null) {
  const parts =
    route.name === 'new'
      ? ['Нова сцена']
      : route.name === 'animatic'
        ? ['Перегляд сцени', sceneHeading]
        : route.name === 'scene'
          ? [sceneHeading]
          : []
  const title = [...parts.filter(Boolean), APP_TITLE].join(' · ')
  useEffect(() => {
    document.title = title
  }, [title])
}

/**
 * After an in-app navigation the clicked control is gone, so focus moves to the new screen's
 * heading (screen readers announce it, Tab continues from there). Not on the first load.
 */
function useFocusOnRouteChange(path: string) {
  const previousPath = useRef(path)
  useEffect(() => {
    if (previousPath.current === path) return
    previousPath.current = path
    requestAnimationFrame(() => document.querySelector<HTMLElement>('main h1')?.focus())
  }, [path])
}
