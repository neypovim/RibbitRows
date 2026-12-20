import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { settlePart } from '../../db/repository'
import type { findPart, Part } from '../../domain/calc/parts'
import { partNews, type PartNews } from '../../domain/progress/counter'
import type { Counter, Progress } from '../../domain/types'
import { useI18n, type MessageKey } from '../../i18n'
import './counter.css'

/** The sentences about what is different now, such as “The calculation now has 84 rows, it was 102”. */
function useNewsTexts() {
  const { t, language } = useI18n()
  const plural = (key: 'rowsNow' | 'stitchesNow', numbers: { now: number; before: number }) =>
    t(`${key}_${new Intl.PluralRules(language).select(numbers.now)}` as MessageKey, numbers)
  return ({ rows, stitches, effects }: PartNews): string[] => [
    ...(rows ? [plural('rowsNow', rows)] : []),
    ...(stitches ? [plural('stitchesNow', stitches)] : []),
    ...(effects.onlyRows ? [t('partShaped')] : []),
  ]
}

/** The most important one, for a place with one line. */
export function useNewsTitle() {
  const texts = useNewsTexts()
  return (news: PartNews): string => texts(news)[0]!
}

interface Props {
  counter: Counter
  progress: Progress
  part: ReturnType<typeof findPart>
}

/** Says that the part of a counter has changed, and what taking that over would do. Nothing happens until the user decides. */
export function PartNote({ counter, progress, part }: Props) {
  const { t } = useI18n()
  const texts = useNewsTexts()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const news = typeof part === 'object' ? partNews(counter, part, progress) : null
  if (!news) return null
  const { endsBefore, effects } = news

  const settle = async (takeOver: boolean) => {
    setBusy(true)
    try {
      await settlePart(counter.id, part as Part, takeOver)
      setFailed(false)
    } catch {
      // Notices would be behind the dialog.
      setFailed(true)
    }
    setBusy(false)
  }
  return (
    <div className="part-note" role="group" aria-label={`${t('partNewsTitle')}: ${counter.name}`}>
      {texts(news).map((text) => <p key={text}><strong>{text}</strong></p>)}
      {endsBefore ? <p>{t('partEndsBefore', { row: progress.currentRow })}</p> : effects.finishes && <p>{t('partFinishes')}</p>}
      {effects.fewerStitches > 0 && <p>{t('counterFewerStitches', { n: effects.fewerStitches })}</p>}
      {failed && <p className="error" role="alert">{t('saveFailed')}</p>}
      <div className="bar">
        <button disabled={busy} onClick={() => void settle(true)}>{t('takeOver')}</button>
        <button disabled={busy} onClick={() => void settle(false)}>{t('keepOld')}</button>
      </div>
    </div>
  )
}

/** The same note for the page of the counter. It is gone once the user has decided. */
export function PartDialog({ onClose, ...note }: Props & { onClose: () => void }) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="part-title"
      // Leaving it decides nothing.
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <h2 id="part-title">{t('partNewsTitle')}</h2>
      <PartNote {...note} />
      <button onClick={onClose}>{t('close')}</button>
    </dialog>,
    document.body,
  )
}
