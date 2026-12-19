import { useEffect, useRef, useState } from 'react'
import { cropRect } from '../../domain/grid/mapping'
import { CORNERS, EDGES, isRectangle, moveHandle, pointOnHandle, toRectangle, type Corner, type Handle } from '../../domain/grid/quad'
import type { Quad } from '../../domain/types'
import type { MessageKey, Translate } from '../../i18n'
import type { ZoomCanvasHandle } from '../../ui/ZoomCanvas'
import { CropCanvas, type GridOverlayProps, type LoupeTarget } from './CropCanvas'

type Direction = 'moveLeft' | 'moveRight' | 'moveUp' | 'moveDown'

const ARROWS: Record<Direction, { symbol: string; x: number; y: number }> = {
  moveLeft: { symbol: '←', x: -1, y: 0 },
  moveRight: { symbol: '→', x: 1, y: 0 },
  moveUp: { symbol: '↑', x: 0, y: -1 },
  moveDown: { symbol: '↓', x: 0, y: 1 },
}
const ALL = Object.keys(ARROWS) as Direction[]
const STEPS = [1, 5, 20]
/** Width of a cell on screen after jumping to an edge. */
const CELL_WIDTH = 28

interface Props extends GridOverlayProps {
  t: Translate
  /** The shape of the grid when the screen was opened. */
  originalCrop: Quad
  changed: boolean
  onReset: () => void
}

export function GridAdjuster({ t, originalCrop, changed, onReset, ...overlay }: Props) {
  const { bitmap, crop, stitches, onChange } = overlay
  const canvas = useRef<ZoomCanvasHandle>(null)
  const loupeTimer = useRef(0)
  const [free, setFree] = useState(() => !isRectangle(crop))
  const [visible, setVisible] = useState(true)
  const [opacity, setOpacity] = useState(70)
  const [step, setStep] = useState(1)
  const [corner, setCorner] = useState<Corner>('topLeft')
  const [loupe, setLoupe] = useState<LoupeTarget | null>(null)

  useEffect(() => () => clearTimeout(loupeTimer.current), [])

  const showLoupe = (target: LoupeTarget | null) => {
    clearTimeout(loupeTimer.current)
    setLoupe(target)
    const grabbed = CORNERS.find((c) => c === target?.handle)
    if (grabbed) setCorner(grabbed)
  }
  const nudge = (handle: Handle, direction: Direction) => {
    const { x, y } = ARROWS[direction]
    const moved = moveHandle(crop, handle, { x: (x * step) / bitmap.width, y: (y * step) / bitmap.height }, free)
    if (moved) onChange(moved)
    // A step of one pixel is hard to see without magnification.
    showLoupe({ handle, t: 0.5 })
    loupeTimer.current = window.setTimeout(() => setLoupe(null), 2500)
  }
  const goTo = (handle: Handle) => {
    const p = pointOnHandle(crop, handle, 0.5)
    const cell = cropRect(crop, bitmap).width / (stitches || 50)
    canvas.current?.centre({ x: p.x * bitmap.width, y: p.y * bitmap.height }, CELL_WIDTH / cell)
  }

  const reset = () => {
    if (!confirm(t('confirmResetGrid'))) return
    setFree(!isRectangle(originalCrop))
    showLoupe(null)
    onReset()
  }

  const nudgeRow = (handle: Handle, name: MessageKey, directions: Direction[]) => (
    <div key={handle} className="nudge">
      <button type="button" className="grow" onClick={() => goTo(handle)}>{t(name)}</button>
      {directions.map((d) => (
        <button type="button" key={d} aria-label={`${t(name)}: ${t(d)}`} onClick={() => nudge(handle, d)}>
          {ARROWS[d].symbol}
        </button>
      ))}
    </div>
  )

  return (
    <section className="adjuster">
      <div className="crop-area">
        <CropCanvas
          {...overlay}
          ref={canvas}
          label={t('cropCanvas')}
          free={free}
          visible={visible}
          opacity={opacity / 100}
          loupe={loupe}
          onLoupe={showLoupe}
        />
      </div>

      <div className="bar">
        <button type="button" aria-label={t('zoomIn')} onClick={() => canvas.current?.zoomBy(1.5)}>+</button>
        <button type="button" aria-label={t('zoomOut')} onClick={() => canvas.current?.zoomBy(1 / 1.5)}>−</button>
        <button type="button" onClick={() => canvas.current?.fit()}>{t('showAll')}</button>
        <label className="step">
          {t('nudgeStep')}
          <select value={step} onChange={(e) => setStep(Number(e.target.value))}>
            {STEPS.map((n) => <option key={n} value={n}>{t('pixels', { n })}</option>)}
          </select>
        </label>
      </div>

      <div className="nudges">
        {EDGES.map((edge) =>
          nudgeRow(edge, `edge_${edge}`, edge === 'left' || edge === 'right' ? ['moveLeft', 'moveRight'] : ['moveUp', 'moveDown']),
        )}
      </div>

      <div className="fields">
        <label className="check">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
          {t('showGrid')}
        </label>
        <label className="field">
          {t('gridOpacity')}
          <input type="range" min={10} max={100} step={5} value={opacity} disabled={!visible} onChange={(e) => setOpacity(Number(e.target.value))} />
        </label>
      </div>

      <label className="check">
        <input
          type="checkbox"
          checked={free}
          onChange={(e) => {
            setFree(e.target.checked)
            if (!e.target.checked) onChange(toRectangle(crop))
          }}
        />
        {t('freeCorners')}
      </label>
      {free && (
        <>
          <label className="field">
            {t('corner')}
            <select value={corner} onChange={(e) => setCorner(e.target.value as Corner)}>
              {CORNERS.map((c) => <option key={c} value={c}>{t(`corner_${c}`)}</option>)}
            </select>
          </label>
          {nudgeRow(corner, `corner_${corner}`, ALL)}
        </>
      )}
      <button type="button" disabled={!changed} onClick={reset}>{t('resetGrid')}</button>
    </section>
  )
}
