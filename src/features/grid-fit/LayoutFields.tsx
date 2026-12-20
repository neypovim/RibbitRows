import type { Chart } from '../../domain/types'
import type { Translate } from '../../i18n'

/** A whole number as typed, with either kind of minus, or NaN. */
export const parseWhole = (s: string) => (/^[-−]?\d{1,6}$/.test(s.trim()) ? Number(s.trim().replace('−', '-')) : NaN)

interface NumberProps {
  label: string
  value: string
  invalid: boolean
  /** Numeric phone keypads often have no minus. */
  negative?: boolean
  placeholder?: string
  onChange: (value: string) => void
}

export function NumberField({ label, value, invalid, negative = false, placeholder, onChange }: NumberProps) {
  return (
    <label className="field">
      {label}
      <input inputMode={negative ? 'text' : 'numeric'} value={value} placeholder={placeholder} aria-invalid={invalid} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

type Direction = Pick<Chart, 'firstRowEdge' | 'stitchNumberingSide' | 'firstRowDirection' | 'alternating'>

/** How the rows and stitches are numbered and worked. */
export function DirectionFields({ t, value, onChange }: { t: Translate; value: Direction; onChange: (changes: Partial<Direction>) => void }) {
  return (
    <>
      <div className="fields">
        <label className="field">
          {t('firstRow')}
          <select value={value.firstRowEdge} onChange={(e) => onChange({ firstRowEdge: e.target.value as Chart['firstRowEdge'] })}>
            <option value="bottom">{t('bottom')}</option>
            <option value="top">{t('top')}</option>
          </select>
        </label>
        <label className="field">
          {t('firstStitch')}
          <select value={value.stitchNumberingSide} onChange={(e) => onChange({ stitchNumberingSide: e.target.value as Chart['stitchNumberingSide'] })}>
            <option value="right">{t('right')}</option>
            <option value="left">{t('left')}</option>
          </select>
        </label>
        <label className="field">
          {t('firstDirection')}
          <select value={value.firstRowDirection} onChange={(e) => onChange({ firstRowDirection: e.target.value as Chart['firstRowDirection'] })}>
            <option value="rtl">{t('rtl')}</option>
            <option value="ltr">{t('ltr')}</option>
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={value.alternating} onChange={(e) => onChange({ alternating: e.target.checked })} />
        {t('alternating')}
      </label>
    </>
  )
}
