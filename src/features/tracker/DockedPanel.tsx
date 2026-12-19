import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { DOCKS, nearestDock, type Dock } from '../../domain/dock/snap'
import type { Point } from '../../domain/types'
import { DockGrip } from './DockGrip'
import { useDock } from './useDock'

/** A pointer that moves less than this is a tap. */
const DRAG_THRESHOLD = 6

const centreOf = (element: Element): Point => {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

interface Props {
  /** The counters. The panel is dragged by them, or by the grip between them. */
  row: ReactNode
  stitch: ReactNode
  /** The rest of the panel. */
  children: ReactNode
  chart: ReactNode
}

/** The chart with the counter panel on one of its sides. Each has its own space, so they never overlap. */
export function DockedPanel({ row, stitch, children, chart }: Props) {
  const [dock, setDock] = useDock()
  const [target, setTarget] = useState<Dock | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const counters = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; from: Point } | null>(null)
  const dragged = useRef(false)

  // Otherwise a quick drag counts as a fling, and the browser drops the next tap to stop it.
  useEffect(() => {
    const element = counters.current
    const prevent = (e: TouchEvent) => {
      if (drag.current && dragged.current) e.preventDefault()
    }
    // React registers touch listeners as passive, which cannot prevent anything.
    element?.addEventListener('touchmove', prevent, { passive: false })
    return () => element?.removeEventListener('touchmove', prevent)
  }, [])

  /** Docks the panel, sliding it there from where it is now. */
  const moveTo = (next: Dock) => {
    const element = panel.current
    if (!element) return
    const from = centreOf(element)
    element.style.transform = ''
    flushSync(() => {
      setTarget(null)
      if (next !== dock) setDock(next)
    })
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const to = centreOf(element)
    element.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: 'none' }], {
      duration: 220,
      easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
    })
  }

  const down = (e: PointerEvent<HTMLDivElement>) => {
    const pressed = e.target as Element
    if (drag.current || e.button !== 0 || pressed.closest('.dock-menu')) return
    dragged.current = false
    drag.current = { id: e.pointerId, from: { x: e.clientX, y: e.clientY } }
    // Captured by the grip itself if it was pressed, so that a tap still clicks it.
    ;(pressed.closest('button') ?? e.currentTarget).setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const { current } = drag
    if (!current || e.pointerId !== current.id || !panel.current || !area.current) return
    const x = e.clientX - current.from.x
    const y = e.clientY - current.from.y
    if (!dragged.current && Math.hypot(x, y) < DRAG_THRESHOLD) return
    dragged.current = true
    panel.current.getAnimations().forEach((a) => a.cancel())
    panel.current.style.transform = `translate(${x}px, ${y}px)`
    const box = area.current.getBoundingClientRect()
    const centre = centreOf(panel.current)
    setTarget(nearestDock({ x: centre.x - box.left, y: centre.y - box.top }, box))
  }
  const end = (e: PointerEvent, next: Dock | null) => {
    if (e.pointerId !== drag.current?.id) return
    drag.current = null
    if (dragged.current) moveTo(next ?? dock)
  }

  return (
    <div ref={area} className="workspace" data-dock={dock}>
      <div ref={panel} className={target ? 'panel dragging' : 'panel'}>
        <div ref={counters} className="counters" onPointerDown={down} onPointerMove={move} onPointerUp={(e) => end(e, target)} onPointerCancel={(e) => end(e, null)}>
          {row}
          <DockGrip dock={dock} onDock={moveTo} wasDragged={() => dragged.current} />
          {stitch}
        </div>
        {children}
      </div>
      {chart}
      {target && DOCKS.map((d) => <div key={d} className={d === target ? `drop-edge ${d} active` : `drop-edge ${d}`} />)}
    </div>
  )
}
