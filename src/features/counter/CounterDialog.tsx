import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { addCounter, changeCounter } from '../../db/repository'
import { effectsOf, withNumbers } from '../../domain/progress/counter'
import { MAX_COUNTER_NAME, MAX_GRID, type Counter, type Progress } from '../../domain/types'
import { useI18n } from '../../i18n'
import { NumberField, parseWhole } from '../grid-fit/LayoutFields'
import './counter.css'

interface Props {
  projectId: string
  /** Left out for a new counter. */
  edited?: { counter: Counter; progress: Progress }
  onClose: () => void
}

const SIDES = ['none', 'right', 'wrong'] as const
const typed = (n: number | undefined) => (n === undefined ? '' : String(n))
/** An empty field means that the number is not known. */
const optional = (text: string) => (text.trim() === '' ? undefined : parseWhole(text))
const valid = (n: number | undefined, max = MAX_GRID) => n === undefined || (n >= 1 && n <= max)

/** Adds a counter, or changes what it counts. */
export function CounterDialog({ projectId, edited, onClose }: Props) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(edited?.counter.name ?? '')
  const [rowsText, setRows] = useState(typed(edited?.counter.rows))
  const [stitchesText, setStitches] = useState(typed(edited?.counter.stitches))
  const [startText, setStart] = useState('1')
  const [side, setSide] = useState<(typeof SIDES)[number]>(edited?.counter.firstRowSide ?? 'none')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  // A part that is shaped has another number of stitches in every row, so there is nothing to type.
  const { source } = edited?.counter ?? {}
  const shaped = source !== undefined && source.stitches === undefined && edited?.counter.stitches === undefined

  const rows = optional(rowsText)
  const stitches = optional(stitchesText)
  const start = parseWhole(startText)
  const invalid = {
    rows: !valid(rows),
    stitches: !valid(stitches),
    start: !edited && !valid(start, valid(rows) ? rows : MAX_GRID),
  }
  const wrong = invalid.rows || invalid.stitches || invalid.start
  const numbers = { ...(rows !== undefined && { rows }), ...(stitches !== undefined && { stitches }) }
  const effects = edited && !wrong ? effectsOf(edited.progress, edited.counter, numbers) : null

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (wrong || !name.trim() || busy) return
    setBusy(true)
    const direction = side === 'none' ? {} : { firstRowSide: side }
    try {
      if (edited) {
        await changeCounter(edited.counter.id, ({ firstRowSide: _, ...counter }) => ({ ...withNumbers(counter, numbers), name, ...direction }))
      } else {
        await addCounter(projectId, { name, ...numbers, ...direction }, start)
      }
      onClose()
    } catch {
      // Notices would be behind the dialog.
      setFailed(true)
      setBusy(false)
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="counter-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
    >
      <form className="counter-form" onSubmit={save}>
        <h2 id="counter-title">{t(edited ? 'editCounter' : 'addCounter')}</h2>
        {failed && <p className="error" role="alert">{t('saveFailed')}</p>}
        <label className="field">
          {t('counterName')}
          <input value={name} maxLength={MAX_COUNTER_NAME} placeholder={t('counterNameExample')} onChange={(e) => setName(e.target.value)} />
        </label>
        <NumberField label={t('counterRows')} value={rowsText} invalid={invalid.rows} onChange={setRows} />
        {source?.stitches !== undefined && (
          <label className="check">
            <input type="checkbox" checked={stitchesText !== ''} onChange={(e) => setStitches(e.target.checked ? typed(edited?.counter.stitches ?? source.stitches) : '')} />
            {t('counterCountStitches')}
          </label>
        )}
        {!shaped && (source === undefined || stitchesText !== '') && (
          <div>
            <NumberField label={t('counterStitches')} value={stitchesText} invalid={invalid.stitches} onChange={setStitches} />
            <p className="muted">{t('counterStitchesHint')}</p>
          </div>
        )}
        {!edited && <NumberField label={t('counterStart')} value={startText} invalid={invalid.start} onChange={setStart} />}
        <label className="field">
          {t('counterSide')}
          <select value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
            {SIDES.map((s) => <option key={s} value={s}>{t(`counterSide_${s}`)}</option>)}
          </select>
        </label>
        {wrong && <p className="error" role="alert">{t('counterRange', { max: MAX_GRID })}</p>}
        {effects?.finishes && <p role="status">{t('counterFinishes')}</p>}
        {effects !== null && effects.fewerStitches > 0 && <p role="status">{t('counterFewerStitches', { n: effects.fewerStitches })}</p>}
        <button className="primary" disabled={wrong || !name.trim() || busy}>{t('save')}</button>
        <button type="button" disabled={busy} onClick={onClose}>{t('cancel')}</button>
      </form>
    </dialog>,
    document.body,
  )
}
