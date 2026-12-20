import { addStitch, finishRow, removeStitch } from '../../domain/progress/progress'
import type { Translate } from '../../i18n'
import { Icon } from '../../ui/Icon'
import type { useSteps } from './useSteps'

interface Props {
  t: Translate
  steps: Pick<ReturnType<typeof useSteps>, 'change' | 'undo' | 'undoable'>
  finished: boolean
}

/** The buttons that count stitches and rows. */
export function Controls({ t, steps: { change, undo, undoable }, finished }: Props) {
  return (
    <div className="controls">
      <button className="add" aria-label={t('addStitch')} onClick={() => void change(addStitch)} disabled={finished}><StitchLabel text={t('addStitch')} /></button>
      <button className="undo" aria-label={t('undo')} title={t('undo')} onClick={() => void undo()} disabled={!undoable}><Icon name="undo" size={28} /></button>
      <button className="remove" aria-label={t('removeStitch')} onClick={() => void change(removeStitch)}><StitchLabel text={t('removeStitch')} /></button>
      <button className="finish" aria-label={t('finishRow')} title={t('finishRow')} onClick={() => void change(finishRow)} disabled={finished}><Icon name="check" /><span className="finish-text">{t('finishRow')}</span></button>
    </div>
  )
}

/** “+1 stitch”. The small panel may only have room for the number. */
function StitchLabel({ text }: { text: string }) {
  const [number, ...unit] = text.split(' ')
  return <span>{number}<span className="unit"> {unit.join(' ')}</span></span>
}
