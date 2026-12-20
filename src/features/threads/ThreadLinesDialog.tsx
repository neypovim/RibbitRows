import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { changeThreadLines } from '../../db/repository'
import { parseThread, showCode } from '../../domain/cells/threads'
import { MAX_CROSSES, MAX_THREAD_CODE, MAX_THREAD_LINES, MAX_THREAD_NAME, type ImageChart, type ThreadLine } from '../../domain/types'
import { useI18n, type Translate } from '../../i18n'
import { NumberField, parseWhole } from '../grid-fit/LayoutFields'
import './threads.css'

/** The code and the name, as far as they are there. */
const nameOf = (t: Translate, { name, thread }: ThreadLine) => [...(thread ? [t('threadWithCode', { code: showCode(thread) })] : []), ...(name ? [name] : [])].join(' · ')

/** Lists the threads that were typed in for a chart with an image, and adds, changes and deletes them. */
export function ThreadLinesDialog({ chart, onClose }: { chart: ImageChart; onClose: () => void }) {
  const { t, language } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [editing, setEditing] = useState<ThreadLine | 'new' | null>(null)
  /** Changed to empty the form for the next thread. */
  const [round, setRound] = useState(0)
  const [added, setAdded] = useState<ThreadLine | null>(null)
  const [deleted, setDeleted] = useState<{ line: ThreadLine; index: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const lines = chart.threads ?? []
  const lineName = (line: ThreadLine) => nameOf(t, line)
  const number = (n: number) => n.toLocaleString(language)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  /** Notices would be behind the dialog, so it shows problems itself. */
  const change = async (action: (lines: ThreadLine[]) => ThreadLine[]): Promise<boolean> => {
    try {
      await changeThreadLines(chart.id, action)
      setFailed(false)
      return true
    } catch {
      setFailed(true)
      return false
    }
  }
  const save = async (line: ThreadLine, another: boolean) => {
    if (!(await change((all) => (all.some((l) => l.id === line.id) ? all.map((l) => (l.id === line.id ? line : l)) : [...all, line])))) return
    setDeleted(null)
    if (another) {
      setAdded(line)
      setRound((n) => n + 1)
    } else leaveForm()
  }
  const leaveForm = () => {
    setEditing(null)
    setAdded(null)
  }
  const remove = async (line: ThreadLine) => {
    const index = lines.indexOf(line)
    if (await change((all) => all.filter((l) => l.id !== line.id))) setDeleted({ line, index })
  }
  const restore = async ({ line, index }: { line: ThreadLine; index: number }) => {
    if (await change((all) => [...all.slice(0, index), line, ...all.slice(index)])) setDeleted(null)
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="thread-lines"
      aria-labelledby="thread-lines-title"
      // Escape and the Android back gesture leave the form first.
      onCancel={(e) => {
        e.preventDefault()
        if (editing) leaveForm()
        else onClose()
      }}
    >
      <h2 id="thread-lines-title">{t(editing === null ? 'threads' : editing === 'new' ? 'addThread' : 'editThread')}</h2>
      {failed && <p className="error" role="alert">{t('saveFailed')}</p>}
      {editing ? (
        <>
          {editing === 'new' && <p role="status" className="muted">{added && t('threadAdded', { name: lineName(added) })}</p>}
          <LineForm
            key={round}
            line={editing === 'new' ? null : editing}
            // The last one that fits was not saved yet.
            more={editing === 'new' && lines.length < MAX_THREAD_LINES - 1}
            onSave={save}
            onCancel={leaveForm}
          />
        </>
      ) : (
        <>
          <p className="muted">{chart.name}</p>
          {lines.length === 0 ? <p>{t('noThreadLines')}</p> : (
            <ul>
              {lines.map((line) => (
                <li key={line.id}>
                  <strong>{lineName(line)}</strong>
                  <span className="muted">{t('crossCount', { n: number(line.count) })}</span>
                  <div className="bar">
                    <button aria-label={`${t('edit')}: ${lineName(line)}`} onClick={() => setEditing(line)}>{t('edit')}</button>
                    <button className="danger" aria-label={`${t('delete')}: ${lineName(line)}`} onClick={() => void remove(line)}>{t('delete')}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="thread-deleted" aria-live="polite">
            {deleted && (
              <>
                <span>{t('threadDeleted', { name: lineName(deleted.line) })}</span>
                <button onClick={() => void restore(deleted)}>{t('undo')}</button>
              </>
            )}
          </div>
          {lines.length > 0 && <p>{t('threadLinesTotal', { n: lines.length, count: number(lines.reduce((sum, l) => sum + l.count, 0)) })}</p>}
          <button className="primary" disabled={lines.length >= MAX_THREAD_LINES} onClick={() => setEditing('new')}>{t('addThread')}</button>
          <button onClick={onClose}>{t('close')}</button>
        </>
      )}
    </dialog>,
    document.body,
  )
}

interface FormProps {
  line: ThreadLine | null
  /** Whether another one can be added after this. */
  more: boolean
  onSave: (line: ThreadLine, another: boolean) => Promise<void>
  onCancel: () => void
}

function LineForm({ line, more, onSave, onCancel }: FormProps) {
  const { t, language } = useI18n()
  const first = useRef<HTMLInputElement>(null)
  const [id] = useState(() => line?.id ?? crypto.randomUUID())
  const [code, setCode] = useState(line?.thread ? showCode(line.thread) : '')
  const [name, setName] = useState(line?.name ?? '')
  const [count, setCount] = useState(line ? String(line.count) : '')
  const [busy, setBusy] = useState(false)
  useEffect(() => first.current?.focus(), [])

  const crosses = parseWhole(count)
  const countValid = crosses >= 0 && crosses <= MAX_CROSSES
  const thread = parseThread(code)
  const result: ThreadLine | null = countValid && (thread || name.trim()) ? { id, name: name.trim(), ...(thread && { thread }), count: crosses } : null

  const save = async (another: boolean) => {
    if (!result || busy) return
    setBusy(true)
    await onSave(result, another)
    setBusy(false)
  }
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void save(more)
      }}
    >
      {/* Locked while saving: the form is emptied afterwards, with whatever was typed meanwhile. */}
      <fieldset disabled={busy}>
        <label className="field">
          {t('threadCodeOptional')}
          <input ref={first} className="code" value={code} maxLength={MAX_THREAD_CODE} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
        </label>
        <label className="field">
          {t('threadName')}
          <input value={name} maxLength={MAX_THREAD_NAME} autoComplete="off" placeholder={t('threadNameExample')} onChange={(e) => setName(e.target.value)} />
        </label>
        <NumberField label={t('crosses')} value={count} invalid={count.trim() !== '' && !countValid} onChange={setCount} />
      </fieldset>
      {count.trim() !== '' && !countValid && <p className="error" role="alert">{t('crossRange', { max: MAX_CROSSES.toLocaleString(language) })}</p>}
      {more && <button className="primary" disabled={!result || busy}>{t('saveAndAdd')}</button>}
      <button type={more ? 'button' : 'submit'} className={more ? '' : 'primary'} disabled={!result || busy} onClick={more ? () => void save(false) : undefined}>{t('save')}</button>
      <button type="button" onClick={onCancel}>{t('cancel')}</button>
    </form>
  )
}
