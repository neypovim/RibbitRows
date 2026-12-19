import { useState } from 'react'
import { EASE, HANDS, HEADS, MEN, middle, WOMEN, type Fit } from '../../domain/calc/sizes'
import { hat, mittens, scarf, sweater, type PieceDraft } from '../../domain/calc/templates'
import { useI18n } from '../../i18n'
import { parseDecimal } from '../../domain/decimal'
import { DecimalField, SelectField } from './fields'
import { isWrong } from '../../domain/calc/form'

const TEMPLATES = ['sweater', 'hat', 'mittens', 'scarf'] as const
type Template = (typeof TEMPLATES)[number]
type Who = 'women' | 'men'

/** Sizes without a source. They start empty, and may stay empty until later. */
const OPEN_SIZES = {
  sweater: ['hem', 'cuff', 'wrist', 'neck', 'neckband'],
  hat: ['band', 'sides', 'crown'],
  mittens: ['cuff', 'tip', 'thumbAround', 'thumb'],
  scarf: [],
} as const satisfies Record<Template, readonly string[]>
type OpenSize = (typeof OPEN_SIZES)[Template][number]

export function TemplatePanel({ onAdd }: { onAdd: (pieces: PieceDraft[]) => void }) {
  const { t } = useI18n()
  const [template, setTemplate] = useState<Template | null>(null)
  const [who, setWho] = useState<Who>('women')
  const [sizeId, setSizeId] = useState('M')
  const [fit, setFit] = useState<Fit>('classic')
  const [typed, setTyped] = useState<Partial<Record<OpenSize, string>>>({})

  const open: readonly OpenSize[] = template ? OPEN_SIZES[template] : []
  const value = (key: OpenSize) => {
    const n = parseDecimal(typed[key] ?? '')
    return n > 0 ? n : null
  }
  const bodies = who === 'women' ? WOMEN : MEN
  const body = bodies.find((s) => s.id === sizeId) ?? bodies[0]!
  const hand = HANDS[who].find((s) => s.id === sizeId) ?? HANDS[who][0]!

  const choose = (next: Template) => {
    if (next === 'scarf') {
      setTemplate(null)
      onAdd(scarf())
    } else {
      setTemplate(next === template ? null : next)
      setSizeId('M')
      setTyped({})
    }
  }
  const add = () => {
    if (template === 'sweater') onAdd(sweater({ size: body, fit, hem: value('hem'), cuff: value('cuff'), wrist: value('wrist'), neck: value('neck'), neckband: value('neckband') }))
    if (template === 'hat') onAdd(hat({ around: middle(HEADS.find((h) => h.id === who)!.around), band: value('band'), sides: value('sides'), crown: value('crown') }))
    if (template === 'mittens') onAdd(mittens({ size: hand, cuff: value('cuff'), tip: value('tip'), thumbAround: value('thumbAround'), thumb: value('thumb') }))
    setTemplate(null)
  }
  const sizes = template === 'mittens' ? HANDS[who] : bodies

  return (
    <div className="templates">
      <div className="template-buttons" role="group" aria-label={t('templates')}>
        {TEMPLATES.map((name) => (
          <button key={name} type="button" aria-expanded={name === 'scarf' ? undefined : template === name} onClick={() => choose(name)}>{t(`template_${name}`)}</button>
        ))}
      </div>
      {template && (
        <section className="template-form" aria-label={t(`template_${template}`)}>
          <div className="fields">
            <SelectField label={t('sizesFor')} value={who} onChange={(w) => { setWho(w); setSizeId('M') }} options={[{ value: 'women', label: t('women') }, { value: 'men', label: t('men') }]} />
            {template !== 'hat' && <SelectField label={t('size')} value={sizeId} onChange={setSizeId} options={sizes.map((s) => ({ value: s.id, label: s.id }))} />}
            {template === 'sweater' && (
              <SelectField label={t('fit')} value={fit} onChange={setFit} options={(Object.keys(EASE) as Fit[]).map((f) => ({ value: f, label: t(`fit_${f}`, { cm: EASE[f] > 0 ? `+${EASE[f]}` : EASE[f] }) }))} />
            )}
          </div>
          <p className="muted">{t('openSizesHint')}</p>
          <div className="fields">
            {open.map((key) => <DecimalField key={key} label={t(`part_${key}`)} value={typed[key] ?? ''} onChange={(v) => setTyped({ ...typed, [key]: v })} />)}
          </div>
          <button type="button" className="primary" disabled={open.some((key) => isWrong(typed[key] ?? ''))} onClick={add}>{t('addPieces')}</button>
        </section>
      )}
    </div>
  )
}
