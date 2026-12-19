import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { DOCKS, type Dock } from '../../domain/dock/snap'
import { useI18n, type MessageKey } from '../../i18n'
import { Icon } from '../../ui/Icon'

const LABELS: Record<Dock, MessageKey> = { top: 'dockTop', bottom: 'dockBottom', left: 'dockLeft', right: 'dockRight' }
const ARROWS: Partial<Record<string, Dock>> = { ArrowUp: 'top', ArrowDown: 'bottom', ArrowLeft: 'left', ArrowRight: 'right' }

interface Props {
  dock: Dock
  onDock: (dock: Dock) => void
  /** True if the pointer was dragged, so that the click which ends a drag is not a tap. */
  wasDragged: () => boolean
}

/** The handle of the panel. A tap opens a menu, and arrow keys move the panel directly. */
export function DockGrip({ dock, onDock, wasDragged }: Props) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const grip = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const choose = (next: Dock) => {
    setOpen(false)
    grip.current?.focus()
    onDock(next)
  }
  const onGripKey = (e: KeyboardEvent) => {
    const next = ARROWS[e.key]
    if (!next) return
    e.preventDefault()
    setOpen(false)
    onDock(next)
  }
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      setOpen(false)
      grip.current?.focus()
      return
    }
    const items = [...e.currentTarget.querySelectorAll('button')]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = { ArrowDown: at + 1, ArrowUp: at - 1 + items.length, Home: 0, End: items.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    items[next % items.length]?.focus()
  }

  return (
    <div
      ref={root}
      className="dock-grip"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={grip}
        aria-label={t('dockHandle')}
        title={t('dockHandle')}
        aria-haspopup="menu"
        aria-expanded={open}
        onKeyDown={onGripKey}
        onClick={(e: MouseEvent) => {
          // A key press has no detail, and never ends a drag.
          if (e.detail === 0 || !wasDragged()) setOpen(!open)
        }}
      >
        <Icon name="grip" />
      </button>
      {open && (
        <div className="dock-menu" role="menu" aria-label={t('dockHandle')} onKeyDown={onMenuKey}>
          {DOCKS.map((d) => (
            <button key={d} role="menuitemradio" aria-checked={d === dock} tabIndex={-1} onClick={() => choose(d)}>{t(LABELS[d])}</button>
          ))}
        </div>
      )}
    </div>
  )
}
