import type { Craft } from '../../domain/types'
import { useI18n } from '../../i18n'
import './projects.css'

const CRAFTS: Craft[] = ['knitting', 'embroidery']

export function CraftField({ value, onChange }: { value: Craft; onChange: (craft: Craft) => void }) {
  const { t } = useI18n()
  return (
    <fieldset className="segments">
      <legend>{t('craft')}</legend>
      {CRAFTS.map((c) => (
        <label key={c}>
          <input type="radio" name="craft" checked={value === c} onChange={() => onChange(c)} />
          {t(c)}
        </label>
      ))}
    </fieldset>
  )
}
