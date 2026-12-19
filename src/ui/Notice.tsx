import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react'

const NoticeContext = createContext<(text: string) => void>(() => {})

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ text: string } | null>(null)
  const notify = useCallback((text: string) => setNotice({ text }), [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(timer)
  }, [notice])

  return (
    <NoticeContext value={notify}>
      {children}
      <div aria-live="polite">{notice && <div className="toast toast-top"><span>{notice.text}</span></div>}</div>
    </NoticeContext>
  )
}

export function useNotify() {
  return use(NoticeContext)
}
