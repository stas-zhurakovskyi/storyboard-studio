import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { XIcon } from 'lucide-react'

interface Notice {
  id: number
  message: string
  tone: 'error' | 'info'
}

interface Announcement {
  id: number
  message: string
  politeness: 'polite' | 'assertive'
}

interface NoticesApi {
  notify: (message: string, tone?: Notice['tone']) => void
  /** Text for screen readers only (status changes like "Кадр 3 у сцені"). */
  announce: (message: string) => void
}

const NoticesContext = createContext<NoticesApi | null>(null)

const DISMISS_AFTER_MILLISECONDS: Record<Notice['tone'], number> = { error: 8000, info: 4000 }

let nextId = 1

/**
 * Failed actions show a dismissible notice; nothing fails silently. Screen readers hear every
 * notice and announcement through two live regions that stay mounted (errors assertive, the
 * rest polite); the visible toasts carry no live role, so nothing is read twice.
 */
export function NoticesProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([])
  const [announcement, setAnnouncement] = useState<Announcement | null>(null)

  const dismiss = useCallback(
    (id: number) => setNotices((current) => current.filter((notice) => notice.id !== id)),
    [],
  )
  const notify = useCallback((message: string, tone: Notice['tone'] = 'error') => {
    const id = nextId++
    setNotices((current) => [...current.slice(-2), { id, message, tone }])
    setAnnouncement({ id, message, politeness: tone === 'error' ? 'assertive' : 'polite' })
  }, [])
  const announce = useCallback(
    (message: string) => setAnnouncement({ id: nextId++, message, politeness: 'polite' }),
    [],
  )
  const api = useMemo(() => ({ notify, announce }), [notify, announce])

  return (
    <NoticesContext.Provider value={api}>
      {children}
      {(['polite', 'assertive'] as const).map((politeness) => (
        <div key={politeness} className="sr-only" aria-live={politeness}>
          {/* A new key per message: the same text announced twice is still read twice. */}
          {announcement?.politeness === politeness && (
            <p key={announcement.id}>{announcement.message}</p>
          )}
        </div>
      ))}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
        {notices.map((notice) => (
          <Toast key={notice.id} notice={notice} onDismiss={dismiss} />
        ))}
      </div>
    </NoticesContext.Provider>
  )
}

/** Dismisses itself after a while, but not while the pointer or focus is on it. */
function Toast({ notice, onDismiss }: { notice: Notice; onDismiss: (id: number) => void }) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (held) return
    const timer = setTimeout(() => onDismiss(notice.id), DISMISS_AFTER_MILLISECONDS[notice.tone])
    return () => clearTimeout(timer)
  }, [held, notice, onDismiss])

  return (
    <div
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ${
        notice.tone === 'error' ? 'bg-alert text-paper' : 'bg-ink text-paper'
      }`}
    >
      <p className="flex-1">{notice.message}</p>
      <button
        type="button"
        onClick={() => onDismiss(notice.id)}
        className="-m-2 flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-white/15"
        aria-label="Закрити повідомлення"
      >
        <XIcon className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

export function useNotices(): NoticesApi {
  const api = useContext(NoticesContext)
  if (!api) throw new Error('useNotices outside NoticesProvider')
  return api
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Щось пішло не так. Спробуйте ще раз.'
}
