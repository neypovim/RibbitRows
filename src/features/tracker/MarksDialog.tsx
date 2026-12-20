import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { changeMarks } from '../../db/repository'
import { rowsOf } from '../../domain/progress/marks'
import { MAX_MARKS, MAX_MARK_TEXT, type Chart, type RowMark } from '../../domain/types'
import { useI18n } from '../../i18n'
import { NumberField, parseWhole } from '../grid-fit/LayoutFields'

interface Props {
  chart: Chart
  currentRow: number
  onClose: () => void
}

const firstRow = (mark: RowMark) => ('row' in mark ? mark.row : mark.from)

/** Lists the marks of a chart, and adds, changes and deletes them. */
export function MarksDialog({ chart, currentRow, onClose }: Props) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [editing, setEditing] = useState<RowMark | 'new' | null>(null)
  const [deleted, setDeleted] = useState<RowMark | null>(null)
  const [failed, setFailed] = useState(false)
  const marks = [...(chart.marks ?? [])].sort((a, b) => firstRow(a) - firstRow(b))

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  /** Notices would be behind the dialog, so it shows problems itself. */
  const change = async (action: (marks: RowMark[]) => RowMark[]): Promise<boolean> => {
    try {
      await changeMarks(chart.id, action)
      setFailed(false)
      return true
    } catch {
      setFailed(true)
      return false
    }
  }
  const save = async (mark: RowMark) => {
    const saved = await change((all) => (all.some((m) => m.id === mark.id) ? all.map((m) => (m.id === mark.id ? mark : m)) : [...all, mark]))
    if (!saved) return
    setDeleted(null)
    setEditing(null)
  }
  const remove = async (mark: RowMark) => {
    if (await change((all) => all.filter((m) => m.id !== mark.id))) setDeleted(mark)
  }
  const restore = async (mark: RowMark) => {
    if (await change((all) => [...all.filter((m) => m.id !== mark.id), mark])) setDeleted(null)
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="marks"
      aria-labelledby="marks-title"
      // Escape and the Android back gesture leave the form first.
      onCancel={(e) => {
        e.preventDefault()
        if (editing) setEditing(null)
        else onClose()
      }}
    >
      <h2 id="marks-title">{t(editing === null ? 'marks' : editing === 'new' ? 'addMark' : 'editMark')}</h2>
      {failed && <p className="error" role="alert">{t('saveFailed')}</p>}
      {editing ? (
        <MarkForm chart={chart} mark={editing === 'new' ? null : editing} currentRow={currentRow} onSave={save} onCancel={() => setEditing(null)} />
      ) : (
        <>
          <p className="muted">{chart.name}</p>
          {marks.length === 0 && <p>{t('noMarks')}</p>}
          {marks.length > 0 && (
            <ul>
              {marks.map((mark) => (
                <li key={mark.id}>
                  <strong>{mark.text}</strong>
                  <MarkRows mark={mark} chart={chart} />
                  <div className="bar">
                    <button aria-label={`${t('edit')}: ${mark.text}`} onClick={() => setEditing(mark)}>{t('edit')}</button>
                    <button className="danger" aria-label={`${t('delete')}: ${mark.text}`} onClick={() => void remove(mark)}>{t('delete')}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mark-deleted" aria-live="polite">
            {deleted && (
              <>
                <span>{t('markDeleted', { text: deleted.text })}</span>
                <button onClick={() => void restore(deleted)}>{t('undo')}</button>
              </>
            )}
          </div>
          <button className="primary" disabled={marks.length >= MAX_MARKS} onClick={() => setEditing('new')}>{t('addMark')}</button>
          <button onClick={onClose}>{t('close')}</button>
        </>
      )}
    </dialog>,
    document.body,
  )
}

/** The first rows and the last one, as rows of the chart and of the garment. */
function MarkRows({ mark, chart }: { mark: RowMark; chart: Chart }) {
  const { t } = useI18n()
  const rows = rowsOf(mark, chart.rows)
  if (rows.length === 0) return <span className="muted">{t('markOutside', { row: firstRow(mark) })}</span>
  const short = (offset: number) => {
    const numbers = rows.map((r) => r + offset)
    return (numbers.length > 5 ? [...numbers.slice(0, 3), '…', numbers.at(-1)] : numbers).join(', ')
  }
  return (
    <span className="muted">
      {t('markRows', { rows: short(0) })}
      {chart.rowOffset !== 0 && ` · ${t('markGarmentRows', { rows: short(chart.rowOffset) })}`}
    </span>
  )
}

interface FormProps {
  chart: Chart
  mark: RowMark | null
  currentRow: number
  onSave: (mark: RowMark) => Promise<void>
  onCancel: () => void
}

function MarkForm({ chart, mark, currentRow, onSave, onCancel }: FormProps) {
  const { t } = useI18n()
  const repeating = mark && 'every' in mark ? mark : null
  const [id] = useState(() => mark?.id ?? crypto.randomUUID())
  const [text, setText] = useState(mark?.text ?? '')
  const [repeats, setRepeats] = useState(repeating !== null)
  const [row, setRow] = useState(String(mark && 'row' in mark ? mark.row : currentRow))
  const [every, setEvery] = useState(repeating ? String(repeating.every) : '')
  const [from, setFrom] = useState(repeating ? String(repeating.from) : '')
  const [to, setTo] = useState(repeating?.to === undefined ? '' : String(repeating.to))
  const [busy, setBusy] = useState(false)

  const within = (n: number, min: number) => n >= min && n <= chart.rows
  const step = parseWhole(every)
  // Every 6 rows means 6, 12, 18 and so on, unless another first row is given.
  const start = from.trim() === '' ? step : parseWhole(from)
  const end = to.trim() === '' ? undefined : parseWhole(to)
  const invalid = {
    row: !within(parseWhole(row), 1),
    every: !within(step, 2),
    from: !within(start, 1),
    to: end !== undefined && !within(end, within(start, 1) ? start : 1),
  }
  const valid = repeats ? !invalid.every && !invalid.from && !invalid.to : !invalid.row
  // Nothing is wrong yet while the number of rows has not been typed.
  const wrong = !valid && (repeats ? every.trim() !== '' : row.trim() !== '')
  const base = { id, text: text.trim() }
  const result: RowMark | null = !valid
    ? null
    : repeats
      ? { ...base, every: step, from: start, ...(end !== undefined && { to: end }) }
      : { ...base, row: parseWhole(row) }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!result || !base.text || busy) return
    setBusy(true)
    await onSave(result)
    setBusy(false)
  }

  return (
    <form className="mark-form" onSubmit={save}>
      <label className="field">
        {t('markText')}
        <input value={text} maxLength={MAX_MARK_TEXT} placeholder={t('markTextExample')} onChange={(e) => setText(e.target.value)} />
      </label>
      <fieldset className="segments">
        <legend>{t('markWhen')}</legend>
        {[false, true].map((value) => (
          <label key={String(value)}>
            <input type="radio" name="repeats" checked={repeats === value} onChange={() => setRepeats(value)} />
            {t(value ? 'markRepeats' : 'markOnce')}
          </label>
        ))}
      </fieldset>
      {repeats ? (
        <>
          <NumberField label={t('markEvery')} value={every} invalid={wrong && invalid.every} onChange={setEvery} />
          <div className="mark-range">
            <NumberField label={t('markFrom')} value={from} placeholder={Number.isNaN(step) ? '' : String(step)} invalid={wrong && invalid.from} onChange={setFrom} />
            <NumberField label={t('markTo')} value={to} placeholder={String(chart.rows)} invalid={wrong && invalid.to} onChange={setTo} />
          </div>
        </>
      ) : (
        <NumberField label={t('counterRow')} value={row} invalid={wrong} onChange={setRow} />
      )}
      {wrong && <p className="error" role="alert">{t(repeats ? 'markRange' : 'numberRange', { max: chart.rows })}</p>}
      {result && <p className="mark-preview"><MarkRows mark={result} chart={chart} /></p>}
      <button className="primary" disabled={!result || !base.text || busy}>{t('save')}</button>
      <button type="button" onClick={onCancel}>{t('cancel')}</button>
    </form>
  )
}
