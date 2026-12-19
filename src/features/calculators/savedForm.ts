import { PATTERNS } from '../../domain/calc/yarn'
import { EMPTY_FORM, MAX_PIECES, type CalculatorForm, type PieceForm } from './form'

/** Belongs to this device, so it is kept out of the projects and their backups. */
const STORAGE_KEY = 'yarn-calculator'
/** To be raised when the form changes in a way that old inputs do not fit. */
const VERSION = 1

const KINDS = ['rectangle', 'trapezoid', 'tube'] as const

type Fields = Record<string, unknown>
const fields = (value: unknown): Fields => (typeof value === 'object' && value !== null ? (value as Fields) : {})
const text = (value: unknown, otherwise = ''): string => (typeof value === 'string' ? value.slice(0, 60) : otherwise)
const oneOf = <T extends string>(all: readonly T[], value: unknown, otherwise: T): T => all.find((x) => x === value) ?? otherwise

/** Never fails: whatever is missing or damaged becomes empty. */
export function parseForm(saved: string | null): CalculatorForm {
  let data: Fields
  try {
    data = fields(JSON.parse(saved ?? 'null'))
  } catch {
    return EMPTY_FORM
  }
  if (data.version !== VERSION) return EMPTY_FORM
  const form = fields(data.form)
  const [yarn, gauge, ribGauge, swatch] = [form.yarn, form.gauge, form.ribGauge, form.swatch].map(fields) as [Fields, Fields, Fields, Fields]
  const pieces = (Array.isArray(form.pieces) ? form.pieces : []).slice(0, MAX_PIECES).map((value, i): PieceForm => {
    const p = fields(value)
    return {
      // Only has to be different for every piece on the page.
      id: `saved-${i}`,
      name: text(p.name),
      kind: oneOf(KINDS, p.kind, 'rectangle'),
      width: text(p.width),
      top: text(p.top),
      height: text(p.height),
      quantity: text(p.quantity, '1'),
      pattern: oneOf(PATTERNS, p.pattern, 'plain'),
      factor: text(p.factor, '1'),
    }
  })
  return {
    yarn: { grams: text(yarn.grams), meters: text(yarn.meters) },
    gauge: { stitches: text(gauge.stitches), rows: text(gauge.rows) },
    ribGauge: { stitches: text(ribGauge.stitches), rows: text(ribGauge.rows) },
    swatch: { width: text(swatch.width), height: text(swatch.height), grams: text(swatch.grams), pattern: oneOf(PATTERNS, swatch.pattern, 'plain') },
    margin: text(form.margin, EMPTY_FORM.margin),
    pieces,
  }
}

export const serializeForm = (form: CalculatorForm): string => JSON.stringify({ version: VERSION, form })

export function loadForm(): CalculatorForm {
  try {
    return parseForm(localStorage.getItem(STORAGE_KEY))
  } catch {
    return EMPTY_FORM
  }
}

export function saveForm(form: CalculatorForm): void {
  try {
    localStorage.setItem(STORAGE_KEY, serializeForm(form))
  } catch {
    // Storage may be blocked or full. The calculator still works, but only until the page is closed.
  }
}
