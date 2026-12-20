import type { Ref } from 'react'
import { listMarks, type Listed } from '../../domain/progress/marks'
import type { RowMark } from '../../domain/types'
import type { Translate } from '../../i18n'
import { Icon } from '../../ui/Icon'

interface Props {
  ref?: Ref<HTMLDivElement>
  /** In the panel, with larger text. Otherwise a strip over the top of the chart. */
  card: boolean
  t: Translate
  row: number
  /** The marks of the current row that are not dismissed. */
  open: RowMark[]
  marks: RowMark[]
  passed: number[]
  onDismiss: () => void
}

/** Nothing makes room for it, so nothing jumps. */
export function MarkBanner({ ref, card, t, row, open, marks, passed, onDismiss }: Props) {
  const lines = ({ items }: Listed) =>
    items.map((item) => <p key={`${item.row} ${item.mark.id}`}><strong>{t('markAt', { row: item.row })}</strong> {item.mark.text}</p>)
  const rest = ({ more }: Listed) => more > 0 && <strong>{t('markMore', { n: more })}</strong>
  const here = listMarks(open, [row])
  const behind = listMarks(marks, passed)
  return (
    <div ref={ref} className={card ? 'mark-banner in-panel' : 'mark-banner'}>
      <div>
        {card && open.length > 0 ? (
          <>
            <p className="mark-row">{t('markRow', { row })}</p>
            {here.items.map(({ mark }) => <p key={mark.id}>{mark.text}</p>)}
          </>
        ) : lines(here)}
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
