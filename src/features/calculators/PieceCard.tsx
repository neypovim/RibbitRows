import { KINDS } from '../../domain/calc/shapes'
import { FACTORS, PATTERNS, type Pattern } from '../../domain/calc/yarn'
import { useI18n } from '../../i18n'
import { parseDecimal } from '../../domain/decimal'
import { DecimalField, SelectField } from './fields'
import { hasFactor, type Evaluation, type PieceForm } from '../../domain/calc/form'

interface Props {
  piece: PieceForm
  evaluated: Evaluation['pieces'][number]
  /** The pattern of the swatch, if there is one. */
  swatch: Pattern | null
  open: boolean
  onToggle: (open: boolean) => void
  onChange: (changes: Partial<PieceForm>) => void
  onCopy: () => void
  onDelete: () => void
}

export function PieceCard({ piece, evaluated: { measures, result, missing, missingGauge }, swatch, open, onToggle, onChange, onCopy, onDelete }: Props) {
  const { t, language } = useI18n()
  const whole = (n: number) => Math.round(n).toLocaleString(language)
  /** One number with a swatch, two without. */
  const range = (kind: 'meters' | 'grams') => {
    if (!result) return ''
    const [from, to] = [whole(result.minimum[kind]), whole(result.enough[kind])]
    return from === to ? from : `${from}–${to}`
  }
  const quantity = parseDecimal(piece.quantity)
  const name = piece.name.trim() || t('unnamedPiece')
  const todo = [
    ...(missing.length > 0 ? [t('enterFields', { what: missing.map((f) => t(`field_${f}`)).join(', ') })] : []),
    ...(missingGauge ? [t(`enter_${missingGauge}`)] : []),
  ].join(' · ')

  return (
    <details className="piece" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary>
        <strong>{name}{quantity > 1 && ` × ${quantity}`}</strong>
        <span className={measures ? 'muted' : 'todo'}>
          {measures ? t('pieceSummary', { castOn: whole(measures.castOn), rows: whole(measures.rows) }) : todo}
          {result && ` · ${t('gramsValue', { n: range('grams') })}`}
        </span>
      </summary>
      <div className="piece-body">
        <label className="field">
          {t('pieceName')}
          <input value={piece.name} maxLength={60} onChange={(e) => onChange({ name: e.target.value })} />
        </label>
        <div className="fields">
          <SelectField label={t('shape')} value={piece.kind} onChange={(kind) => onChange({ kind })} options={KINDS.map((k) => ({ value: k, label: t(`shape_${k}`) }))} />
          <DecimalField label={t(piece.kind === 'tube' ? 'around' : piece.kind === 'trapezoid' ? 'widthStart' : 'widthCm')} value={piece.width} onChange={(width) => onChange({ width })} />
          {piece.kind === 'trapezoid' && <DecimalField label={t('widthEnd')} value={piece.top} wrong={piece.top.trim() !== '' && Number.isNaN(parseDecimal(piece.top))} onChange={(top) => onChange({ top })} />}
          <DecimalField label={t('lengthCm')} value={piece.height} onChange={(height) => onChange({ height })} />
          <label className="field">
            {t('quantity')}
            <input inputMode="numeric" maxLength={2} value={piece.quantity} aria-invalid={!(Number.isInteger(quantity) && quantity > 0)} onChange={(e) => onChange({ quantity: e.target.value })} />
          </label>
          <SelectField
            label={t('pattern')}
            value={piece.pattern}
            onChange={(pattern) => onChange({ pattern, factor: FACTORS[pattern].toLocaleString(language) })}
            options={PATTERNS.map((p) => ({ value: p, label: t(`pattern_${p}`) }))}
          />
          {hasFactor(piece.pattern, swatch) && <DecimalField label={t('factor')} value={piece.factor} wrong={!(parseDecimal(piece.factor) > 0 && parseDecimal(piece.factor) <= 3)} onChange={(factor) => onChange({ factor })} />}
        </div>
        {hasFactor(piece.pattern, swatch) && <p className="muted">{t('factorHint')}</p>}
        {swatch !== null && swatch !== 'plain' && piece.pattern === swatch && <p className="muted">{t('factorInSwatch')}</p>}
        {measures && (
          <dl className="numbers">
            <div><dt>{t('castOn')}</dt><dd>{whole(measures.castOn)}</dd></div>
            <div><dt>{t('rows')}</dt><dd>{whole(measures.rows)}</dd></div>
            <div><dt>{t('area')}</dt><dd>{t('areaValue', { n: whole(measures.area) })}</dd></div>
            <div><dt>{t('allStitches')}</dt><dd>{whole(measures.stitches)}</dd></div>
            {result && <div><dt>{t(quantity > 1 ? 'yarnForAll' : 'yarnForOne', { n: quantity })}</dt><dd>{t('metersValue', { n: range('meters') })} · {t('gramsValue', { n: range('grams') })}</dd></div>}
          </dl>
        )}
        <div className="bar">
          <button type="button" onClick={onCopy}>{t('copyPiece')}</button>
          <button type="button" className="danger" onClick={onDelete}>{t('delete')}</button>
        </div>
      </div>
    </details>
  )
}
