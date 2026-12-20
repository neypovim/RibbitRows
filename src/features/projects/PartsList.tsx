import { useState } from 'react'
import { goTo, paths } from '../../app/router'
import { startPart } from '../../db/repository'
import { partsOf, stitchSpan } from '../../domain/calc/parts'
import { listedCopies, partName } from '../../domain/progress/counter'
import type { Counter, YarnCalculation } from '../../domain/types'
import { useI18n } from '../../i18n'
import type { Attempt } from './CalculationCard'

interface Props {
  calculation: YarnCalculation
  counters: Counter[]
  attempt: Attempt
}

/** The parts of a calculation whose size is known. Every one that is knitted can have a counter. */
export function PartsList({ calculation, counters, attempt }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const parts = partsOf(calculation.inputs)
  if (parts.length === 0) return null

  const start = async (pieceId: string, copy: number) => {
    setBusy(true)
    await attempt(async () => goTo(paths.counter(await startPart(calculation.id, pieceId, copy, t('unnamedPiece')))))
    setBusy(false)
  }
  return (
    <div>
      <h3>{t('partsToCount')}</h3>
      <ul className="parts">
        {parts.flatMap((part) => {
          const started = new Map(counters.flatMap(({ id, source: s }) => (s?.calculationId === calculation.id && s.pieceId === part.pieceId ? [[s.copy, id]] : [])))
          const listed = listedCopies(part.copies, new Set(started.keys()))
          const own = part.name || t('unnamedPiece')
          const { rows, castOn } = part
          const stitches = stitchSpan(part)
          const items = listed.map((copy) => {
            const name = partName(own, copy, part.copies)
            const id = started.get(copy)
            return (
              <li key={`${part.pieceId} ${copy}`}>
                <div>
                  <strong>{name}</strong>
                  <p className="muted">{stitches === null ? t('partRowsCastOn', { rows, castOn }) : t('partRowsStitches', { rows, stitches })}</p>
                </div>
                {id === undefined
                  ? <button disabled={busy} aria-label={`${t('startCounter')}: ${name}`} onClick={() => void start(part.pieceId, copy)}>{t('startCounter')}</button>
                  : <a className="button primary" aria-label={`${t('openCounter')}: ${name}`} href={paths.counter(id)}>{t('openCounter')}</a>}
              </li>
            )
          })
          const more = part.copies - listed.length
          return more > 0 ? [...items, <li key={part.pieceId} className="muted">{t('moreCopies', { n: more, name: own })}</li>] : items
        })}
      </ul>
    </div>
  )
}
