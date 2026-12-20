import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react'

interface Action {
  label: string
  run: () => void
}
/** Shows a message for a while, with a button if there is an action. Returns a function that takes it away early. */
type Notify = (text: string, action?: Action) => () => void

const NoticeContext = createContext<Notify>(() => () => {})

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ text: string; action?: Action } | null>(null)
  const notify = useCallback<Notify>((text, action) => {
    const shown = { text, action }
    setNotice(shown)
    // Only this message, not one that came after it.
    return () => setNotice((current) => (current === shown ? null : current))
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), notice.action ? 10_000 : 6000)
    return () => clearTimeout(timer)
  }, [notice])

  return (
    <NoticeContext value={notify}>
      {children}
      <div aria-live="polite">
        {notice && (
          <div className="toast toast-top">
            <span>{notice.text}</span>
            {notice.action && (
              <button
                type="button"
                onClick={() => {
                  notice.action?.run()
                  setNotice(null)
                }}
              >
                {notice.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </NoticeContext>
  )
}

export function useNotify() {
  return use(NoticeContext)
}
