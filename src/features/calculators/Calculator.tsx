import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { PieceDraft } from '../../domain/calc/templates'
import { FACTORS, PATTERNS, type Purchase } from '../../domain/calc/yarn'
import { useI18n } from '../../i18n'
import { useNotify } from '../../ui/Notice'
import './calculators.css'
import { DecimalField, SelectField } from './fields'
import { clearPieces, EMPTY_FORM, evaluate, MAX_PIECES, restorePieces, settleBasis, swatchBasis, swatchOutdated, type CalculatorForm, type Evaluation, type PieceForm, type SwatchBasis } from '../../domain/calc/form'
import { MissingList, PartialNote } from './MissingList'
import { PieceCard } from './PieceCard'
import { TemplatePanel } from './TemplatePanel'

interface Props {
  form: CalculatorForm
  setForm: Dispatch<SetStateAction<CalculatorForm>>
  /** What the swatch was entered for. Not part of the calculation. */
  basis: SwatchBasis
  setBasis: Dispatch<SetStateAction<SwatchBasis>>
  /** Above the form: where this is, and what there is to know about it. */
  header: ReactNode
  /** Below the totals. */
  actions: ReactNode
  /** Whether the pieces, or everything, can be cleared at once. Not for a saved calculation. */
  clearable?: boolean
}

/** The form and its results. Where the inputs come from and go to is up to the page. */
export function Calculator({ form, setForm, basis, setBasis, header, actions, clearable = false }: Props) {
  const { t, language } = useI18n()
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const results = useRef<HTMLElement>(null)
  const notify = useNotify()
  /** Changed to close the form of a template. */
  const [round, setRound] = useState(0)
  /** Takes the offer to undo away. */
  const dismiss = useRef(() => {})
  // It could not bring the pieces back to a page that is closed.
  useEffect(() => () => dismiss.current(), [])
  const evaluation = evaluate(form)
  const { result, partial, swatchUsed, ribUsed } = evaluation
  const outdated = swatchOutdated(form, basis)
  const confirmSwatch = () => setBasis(swatchBasis(form))

  const set = <K extends 'yarn' | 'gauge' | 'ribGauge' | 'swatch'>(section: K, changes: Partial<CalculatorForm[K]>) => {
    setForm((f) => ({ ...f, [section]: { ...f[section], ...changes } }))
    if (section === 'swatch') confirmSwatch()
  }
  const setPieces = (change: (pieces: PieceForm[]) => PieceForm[]) => setForm((f) => ({ ...f, pieces: change(f.pieces).slice(0, MAX_PIECES) }))
  const toggle = (id: string, open: boolean) =>
    setOpened((ids) => {
      if (ids.has(id) === open) return ids
      const next = new Set(ids)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })
  const typed = (n: number | null) => (n === null ? '' : n.toLocaleString(language, { useGrouping: false, maximumFractionDigits: 2 }))

  const addDrafts = (drafts: PieceDraft[]) => {
    const pieces = drafts.map((d): PieceForm => ({
      id: crypto.randomUUID(), name: t(`piece_${d.name}`), kind: d.kind, pattern: d.pattern,
      width: typed(d.width), top: typed(d.top), height: typed(d.height), quantity: String(d.quantity), factor: typed(FACTORS[d.pattern]),
    }))
    setPieces((all) => [...all, ...pieces])
    if (pieces.length === 1) toggle(pieces[0]!.id, true)
  }
  const addEmpty = () => {
    const id = crypto.randomUUID()
    setPieces((all) => [...all, { id, name: '', kind: 'rectangle', width: '', top: '', height: '', quantity: '1', pattern: 'plain', factor: typed(1) }])
    toggle(id, true)
  }
  const copy = (piece: PieceForm) => {
    const id = crypto.randomUUID()
    setPieces((all) => all.flatMap((p) => (p.id === piece.id ? [p, { ...p, id }] : [p])))
    toggle(id, true)
  }
  const clear = () => {
    const cleared = form.pieces
    setForm(clearPieces)
    setRound((n) => n + 1)
    dismiss.current = notify(t('piecesCleared'), { label: t('undo'), run: () => setForm((f) => restorePieces(f, cleared)) })
  }

  return (
    <main className="page calculator">
      <header className="calculator-head">{header}</header>

      <div className="calculator-form" onBlur={() => setBasis((b) => settleBasis(b, form))}>
        <section className="card">
          <h2>{t('yarnOnLabel')}</h2>
          <div className="fields">
            <DecimalField label={t('gramsPerSkein')} value={form.yarn.grams} onChange={(grams) => set('yarn', { grams })} />
            <DecimalField label={t('metersPerSkein')} value={form.yarn.meters} onChange={(meters) => set('yarn', { meters })} />
          </div>
        </section>

        <section className="card">
          <h2>{t('gaugeTitle')}</h2>
          <div className="fields">
            <DecimalField label={t('gauge_stitches')} value={form.gauge.stitches} onChange={(stitches) => set('gauge', { stitches })} />
            <DecimalField label={t('gauge_rows')} value={form.gauge.rows} onChange={(rows) => set('gauge', { rows })} />
          </div>
          {ribUsed && (
            <>
              <p className="muted">{t('ribGaugeHint')}</p>
              <div className="fields">
                <DecimalField label={t('ribStitches')} value={form.ribGauge.stitches} onChange={(stitches) => set('ribGauge', { stitches })} />
                <DecimalField label={t('ribRows')} value={form.ribGauge.rows} onChange={(rows) => set('ribGauge', { rows })} />
              </div>
            </>
          )}
        </section>

        <section className="card">
          <h2>{t('swatchTitle')}</h2>
          <p className="muted">{t('swatchHint')}</p>
          <div className="fields">
            <DecimalField label={t('swatchWidth')} value={form.swatch.width} onChange={(width) => set('swatch', { width })} />
            <DecimalField label={t('swatchHeight')} value={form.swatch.height} onChange={(height) => set('swatch', { height })} />
            <DecimalField label={t('swatchGrams')} value={form.swatch.grams} onChange={(grams) => set('swatch', { grams })} />
            <SelectField label={t('swatchPattern')} value={form.swatch.pattern} onChange={(pattern) => set('swatch', { pattern })} options={PATTERNS.map((p) => ({ value: p, label: t(`pattern_${p}`) }))} />
          </div>
          {evaluation.oddSwatch && <p className="error" role="alert">{t('oddSwatch')}</p>}
        </section>

        <section className="card">
          <div className="bar">
            <h2 className="grow">{t('piecesTitle')}</h2>
            {clearable && <button type="button" className="danger" disabled={form.pieces.length === 0} onClick={clear}>{t('clearPieces')}</button>}
          </div>
          <p className="muted">{t('templatesHint')}</p>
          <TemplatePanel key={round} onAdd={addDrafts} />
          {form.pieces.map((piece, i) => (
            <PieceCard
              key={piece.id}
              piece={piece}
              evaluated={evaluation.pieces[i]!}
              swatch={swatchUsed ? form.swatch.pattern : null}
              open={opened.has(piece.id)}
              onToggle={(open) => toggle(piece.id, open)}
              onChange={(changes) => setPieces((all) => all.map((p) => (p.id === piece.id ? { ...p, ...changes } : p)))}
              onCopy={() => copy(piece)}
              onDelete={() => setPieces((all) => all.filter((p) => p.id !== piece.id))}
            />
          ))}
          <button type="button" disabled={form.pieces.length >= MAX_PIECES} onClick={addEmpty}>{t('addPiece')}</button>
        </section>

        <section className="card">
          <DecimalField label={t('margin')} value={form.margin} wrong={evaluation.missing.some((m) => m.section === 'margin')} onChange={(margin) => setForm((f) => ({ ...f, margin }))} />
        </section>

        {clearable && (
          <button
            type="button"
            className="danger"
            onClick={() => {
              if (!confirm(t('confirmReset'))) return
              dismiss.current()
              setForm(EMPTY_FORM)
            }}
          >
            {t('resetCalculator')}
          </button>
        )}
      </div>

      <section ref={results} className="card results" aria-labelledby="results-title">
        <h2 id="results-title">{t('resultTitle')}</h2>
        <Results form={form} evaluation={evaluation} onConfirmSwatch={outdated ? confirmSwatch : null} />
        <div className="calculator-actions">{actions}</div>
      </section>

      {result && (
        <button type="button" className="result-bar" onClick={() => results.current?.scrollIntoView({ block: 'start' })}>
          <strong>{t('skeins', { n: result.enough.skeins.toLocaleString(language) })}</strong>
          <span>{t(partial ? 'partialTotal' : outdated ? 'checkSwatch' : swatchUsed ? 'fromSwatch' : 'roughEstimate')}</span>
        </button>
      )}
    </main>
  )
}

interface ResultsProps {
  form: CalculatorForm
  evaluation: Evaluation
  /** If the swatch may be from another yarn. */
  onConfirmSwatch: (() => void) | null
}

function Results({ form, evaluation, onConfirmSwatch }: ResultsProps) {
  const { t } = useI18n()
  const { result, partial, swatchUsed } = evaluation
  const common = { margin: form.margin, partial }
  if (!result)
    return (
      <div role="status">
        <p>{t('stillMissing')}</p>
        <MissingList form={form} evaluation={evaluation} />
      </div>
    )
  return (
    <>
      {partial && (
        <div role="status" className="partial-note">
          <PartialNote form={form} evaluation={evaluation} />
          <MissingList form={form} evaluation={evaluation} />
        </div>
      )}
      {onConfirmSwatch && (
        <div className="note swatch-note">
          <p role="status"><strong>{t('swatchOutdated')}</strong> {t('swatchOutdatedHint')}</p>
          <button type="button" onClick={onConfirmSwatch}>{t('confirmSwatch')}</button>
        </div>
      )}
      {swatchUsed ? (
        <Total title={t('fromSwatch')} amount={result.minimum} {...common} />
      ) : (
        <>
          <p><strong className="rough">{t('roughEstimate')}</strong></p>
          <p className="muted">{t('roughHint')}</p>
          <Total title={t('minimumTitle')} amount={result.minimum} {...common} />
          <Total title={t('enoughTitle')} amount={result.enough} {...common} strong />
        </>
      )}
      {!partial && <p>{t('dyeLot')}</p>}
    </>
  )
}

function Total({ title, amount, margin, partial, strong = false }: { title: string; amount: Purchase; margin: string; partial: boolean; strong?: boolean }) {
  const { t, language } = useI18n()
  const label = partial ? t('partialTitle', { title }) : title
  const whole = (n: number) => Math.round(n).toLocaleString(language)
  return (
    <div className={`total${partial ? ' incomplete' : strong ? ' strong' : ''}`} role="group" aria-label={label}>
      <p>{label}</p>
      <p className="total-skeins">{t('skeins', { n: whole(amount.skeins) })}</p>
      <p>{t(partial ? 'partialYarn' : 'totalYarn', { meters: whole(amount.meters), grams: whole(amount.grams) })}</p>
      <p className="muted">{t('totalMargin', { margin, left: whole(amount.leftover) })}</p>
    </div>
  )
}
