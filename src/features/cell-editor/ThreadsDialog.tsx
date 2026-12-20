import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { parseThread, sameThread, showCode, threadTotals } from '../../domain/cells/threads'
import { MAX_THREAD_CODE, type PaletteEntry, type Thread } from '../../domain/types'
import { useI18n } from '../../i18n'
import { Swatch } from './Swatch'

interface Props {
  palette: PaletteEntry[]
  /** From `countCells`. */
  counts: number[]
  /** The last change could not be saved. */
  failed: boolean
  entryName: (n: number) => string
  onChange: (n: number, thread: Thread | null) => void
  onClose: () => void
}

/** Lists the colors of an embroidery chart with their cells, and takes a thread code for each. */
export function ThreadsDialog({ palette, counts, failed, entryName, onChange, onClose }: Props) {
  const { forCraft, language } = useI18n()
  const t = forCraft('embroidery')
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLUListElement>(null)
  /** Colors that are not in view, or only in part, until the list is scrolled down. */
  const [below, setBelow] = useState(0)
  const totals = threadTotals(palette, counts)
  const number = (n: number) => n.toLocaleString(language)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const countBelow = () => {
    const element = list.current
    if (!element) return
    const end = element.getBoundingClientRect().bottom + 1
    setBelow([...element.children].filter((e) => e.getBoundingClientRect().bottom > end).length)
  }
  useEffect(() => {
    // Rows get higher when a thread is shared, and the list gets lower with the window.
    const observer = new ResizeObserver(countBelow)
    for (const element of [list.current!, ...list.current!.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [])

  /** A code that is still being typed is taken over when its field loses the focus. */
  const close = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    onClose()
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="threads"
      aria-labelledby="threads-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <h2 id="threads-title">{t('threads')}</h2>
      <p className="muted">{t('threadsHint')}</p>
      {failed && <p className="error" role="alert">{t('saveFailed')}</p>}
      <div className="threads-list">
        <ul ref={list} onScroll={countBelow}>
          {palette.map((entry, i) => {
            const n = i + 1
            const total = totals.find((x) => sameThread(x.thread, entry.thread))
            const others = total?.colours.filter((c) => c !== n) ?? []
            return (
              <li key={entry.id}>
                <Swatch n={n} entry={entry} />
                <div>
                  <strong>{entryName(n)}</strong>
                  <span className="muted">{t('stitches')}: {number(counts[n]!)}</span>
                </div>
                <CodeField title={t('code')} label={t('threadCode', { name: entryName(n) })} thread={entry.thread} onChange={(thread) => onChange(n, thread)} />
                {total && others.length > 0 && <p className="muted">{t('sharedThread', { names: others.map(entryName).join(', '), count: number(total.cells) })}</p>}
              </li>
            )
          })}
        </ul>
        {/* Without it, a list that is cut off between two colors looks complete. Screen readers get the whole list anyway. */}
        {below > 0 && <span className="more-below" aria-hidden="true">↓ {t('moreBelow', { n: below })}</span>}
      </div>
      <p role="status">{t('coloursWithThread', { n: palette.filter((e) => e.thread).length, total: palette.length })}</p>
      <button className="primary" onClick={close}>{t('close')}</button>
    </dialog>,
    document.body,
  )
}

function CodeField({ title, label, thread, onChange }: { title: string; label: string; thread?: Thread; onChange: (thread: Thread | null) => void }) {
  const [code, setCode] = useState(thread?.code ?? '')
  const next = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const fields = [...e.currentTarget.closest('ul')!.querySelectorAll('input')]
    const following = fields[fields.indexOf(e.currentTarget) + 1]
    if (following) following.select()
    else e.currentTarget.blur()
  }
  return (
    <label>
      <span aria-hidden="true">{title}</span>
      <input
        aria-label={label}
        value={code}
        maxLength={MAX_THREAD_CODE}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="next"
        onChange={(e) => setCode(e.target.value)}
        onKeyDown={next}
        onBlur={() => {
          const typed = parseThread(code)
          setCode(typed ? showCode(typed) : '')
          onChange(typed)
        }}
      />
    </label>
  )
}
