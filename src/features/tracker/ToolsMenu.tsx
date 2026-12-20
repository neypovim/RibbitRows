import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../../i18n'
import { Icon } from '../../ui/Icon'

/** One button for all the tools that are rarely needed, for a panel without room for them. */
export function ToolsMenu({ children }: { children: (close: () => void) => ReactNode }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const cancel = (e: KeyboardEvent) => {
      // While a side is chosen, Escape only leaves that.
      if (e.key !== 'Escape' || menu.current?.querySelector('.placement')) return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('keydown', cancel)
    return () => document.removeEventListener('keydown', cancel)
  }, [open])

  return (
    <div
      className="tools"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button ref={button} className="open-tools" aria-label={t('tools')} title={t('tools')} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="tools" />
      </button>
      {open && (
        <>
          {/* Covers the whole screen, so that closing the menu never marks a stitch. */}
          <div className="menu-cover" onClick={close} />
          <div ref={menu} className="tool-menu" role="group" aria-label={t('tools')}>{children(close)}</div>
        </>
      )}
    </div>
  )
}
