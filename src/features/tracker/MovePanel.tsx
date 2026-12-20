import { useEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { Point } from '../../domain/types'
import { useI18n, type MessageKey } from '../../i18n'
import { Icon } from '../../ui/Icon'
import { DOCKS, type Dock } from './useDock'

const LABELS: Record<Dock, MessageKey> = { top: 'dockTop', bottom: 'dockBottom', left: 'dockLeft', right: 'dockRight' }

const centreOf = (element: Element): Point => {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

interface Props {
  panel: RefObject<HTMLElement | null>
  dock: Dock
  onDock: (dock: Dock) => void
  /** In a menu, the button shows its name. */
  labelled?: boolean
}

/** The button that moves the panel: it offers the four sides of the screen, and a tap on one docks the panel there. */
export function MovePanel({ panel, dock, onDock, labelled }: Props) {
  const { t } = useI18n()
  const [placing, setPlacing] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!placing) return
    const cancel = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setPlacing(false)
      button.current?.focus()
    }
    document.addEventListener('keydown', cancel)
    return () => document.removeEventListener('keydown', cancel)
  }, [placing])

  /** Docks the panel, sliding it there from where it is now. */
  const place = (next: Dock) => {
    const element = panel.current
    const from = element && centreOf(element)
    flushSync(() => {
      setPlacing(false)
      if (next !== dock) onDock(next)
    })
    button.current?.focus()
    if (!from || next === dock || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const to = centreOf(element)
    element.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: 'none' }], {
      duration: 220,
      easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
    })
  }

  return (
    <div
      className="move-panel"
      onBlur={(e) => {
        // Tabbing past the last side.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setPlacing(false)
      }}
    >
      <button ref={button} aria-label={t('movePanel')} title={t('movePanel')} aria-expanded={placing} onClick={() => setPlacing(!placing)}>
        <Icon name="move" />{labelled && <span>{t('movePanel')}</span>}
      </button>
      {placing && (
        // Covers the whole screen, so no tap reaches the chart. A tap beside the sides cancels.
        <div className="placement" role="group" aria-label={t('placePanel')} onClick={(e) => e.target === e.currentTarget && setPlacing(false)}>
          {DOCKS.map((d) => (
            <button key={d} className={d} aria-current={d === dock || undefined} onClick={() => place(d)}>
              <span>{t(LABELS[d])}{d === dock && <small>{t('dockHere')}</small>}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
