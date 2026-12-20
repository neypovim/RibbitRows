import type { Ref } from 'react'
import { listMarks, type Listed } from '../../domain/progress/marks'
import type { RowMark } from '../../domain/types'
import type { Translate } from '../../i18n'
import { Icon } from '../../ui/Icon'

interface Props {
  ref: Ref<HTMLDivElement>
  t: Translate
  row: number
  /** The marks of the current row that are not dismissed. */
  open: RowMark[]
  marks: RowMark[]
  passed: number[]
  onDismiss: () => void
}

/** A strip over the top of the chart. Nothing makes room for it, so nothing jumps. */
export function MarkBanner({ ref, t, row, open, marks, passed, onDismiss }: Props) {
  const lines = ({ items }: Listed) =>
    items.map((item) => <p key={`${item.row} ${item.mark.id}`}><strong>{t('markAt', { row: item.row })}</strong> {item.mark.text}</p>)
  const rest = ({ more }: Listed) => more > 0 && <strong>{t('markMore', { n: more })}</strong>
  const here = listMarks(open, [row])
  const behind = listMarks(marks, passed)
  return (
    <div ref={ref} className="mark-banner">
      <div>
        {lines(here)}
        {here.more > 0 && <p>{rest(here)}</p>}
        {passed.length > 0 && (
          <>
            {/* The number comes first, because the end of a long list may have to be scrolled to. */}
            <p className="passed"><span>{t('marksPassed')}</span> {rest(behind)}</p>
            {lines(behind)}
          </>
        )}
      </div>
      <button aria-label={t('dismissMark')} title={t('dismissMark')} onClick={onDismiss}><Icon name="close" /></button>
    </div>
  )
}
