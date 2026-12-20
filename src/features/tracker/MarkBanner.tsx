import { useEffect, useId, useRef, useState, type Ref, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { listMarks, type Listed } from '../../domain/progress/marks'
import type { RowMark } from '../../domain/types'
import type { Translate } from '../../i18n'
import { Icon } from '../../ui/Icon'

interface Props {
  ref?: Ref<HTMLDivElement>
  /** In the panel, with larger text. Otherwise a strip over the top of the chart. */
  card: boolean
  /** What the full text covers: the panel, or the chart. */
  cover: RefObject<HTMLElement | null>
  t: Translate
  row: number
  /** The marks of the current row that are not dismissed. */
  open: RowMark[]
  marks: RowMark[]
  passed: number[]
  onDismiss: () => void
}

/**
 * One line with the beginning of the first mark, and a button that shows all of the text.
 * Nothing makes room for it, so nothing jumps. Needs a key for what it shows, so that other marks start with one line again.
 */
export function MarkBanner({ ref, card, cover, t, row, open, marks, passed, onDismiss }: Props) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const arrow = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const collapse = () => {
    setExpanded(false)
    arrow.current?.focus()
  }

  useEffect(() => {
    if (!expanded) return
    closeButton.current?.focus()
    const cancel = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setExpanded(false)
      arrow.current?.focus()
    }
    document.addEventListener('keydown', cancel)
    return () => document.removeEventListener('keydown', cancel)
  }, [expanded])

  const behind: Listed = listMarks(marks, passed)
  const first = open.length > 0 ? { row, mark: open[0]! } : behind.items[0]
  if (!first) return null
  const others = open.length + behind.items.length + behind.more - 1
  return (
    <>
      <div ref={ref} className={card ? 'mark-banner in-panel' : 'mark-banner'}>
        <p><strong className={open.length > 0 ? 'current-row' : undefined}>{t(open.length > 0 ? 'markAt' : 'markPassed', { row: first.row })}</strong> {first.mark.text}</p>
        {others > 0 && <span className="others">{t('markMore', { n: others })}</span>}
        <button ref={arrow} aria-label={t('expandMark')} title={t('expandMark')} aria-expanded={expanded} aria-controls={expanded ? id : undefined} onClick={() => setExpanded(true)}><Icon name="down" /></button>
        <button aria-label={t('dismissMark')} title={t('dismissMark')} onClick={onDismiss}><Icon name="close" /></button>
      </div>
      {expanded && cover.current && createPortal(
        <div
          id={id}
          className={card ? 'mark-full in-panel' : 'mark-full'}
          role="group"
          aria-label={t('markFull')}
          // Tabbing to something that it may cover.
          onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setExpanded(false)}
        >
          <div className="mark-full-head">
            <strong>{open.length > 0 ? t('markRow', { row }) : t('marksPassed')}</strong>
            <button ref={closeButton} onClick={collapse}><Icon name="close" />{t('collapseMark')}</button>
          </div>
          {/* Scrolls with the keyboard, too. */}
          <div className="mark-full-text" tabIndex={0}>
            {open.map((mark) => <p key={mark.id}>{mark.text}</p>)}
            {open.length > 0 && passed.length > 0 && <p className="passed">{t('marksPassed')}</p>}
            {behind.items.map(({ row: r, mark }) => <p key={`${r} ${mark.id}`}><strong>{t('markAt', { row: r })}</strong> {mark.text}</p>)}
            {behind.more > 0 && <p><strong>{t('markMore', { n: behind.more })}</strong></p>}
          </div>
        </div>,
        cover.current,
      )}
    </>
  )
}
