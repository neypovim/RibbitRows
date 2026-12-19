import { EMPTY_FORM, MAX_PIECES, MAX_TEXT, type CalculatorForm, type PieceForm } from '../domain/calc/form'
import { KINDS } from '../domain/calc/shapes'
import { PATTERNS } from '../domain/calc/yarn'

/** Belongs to this device, so it is kept out of the projects and their backups. */
const STORAGE_KEY = 'yarn-calculator'
/** To be raised when the form changes in a way that old inputs do not fit. */
const VERSION = 1

type Fields = Record<string, unknown>
const fields = (value: unknown): Fields => (typeof value === 'object' && value !== null ? (value as Fields) : {})
const text = (value: unknown, otherwise = ''): string => (typeof value === 'string' ? value.slice(0, MAX_TEXT) : otherwise)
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

function load(key: string): CalculatorForm | null {
  try {
    const saved = localStorage.getItem(key)
    return saved === null ? null : parseForm(saved)
  } catch {
    return null
  }
}

function save(key: string, form: CalculatorForm): void {
  try {
    localStorage.setItem(key, serializeForm(form))
  } catch {
    // Storage may be blocked or full. The calculator still works, but only until the page is closed.
  }
}

/** The last inputs of the calculator that belongs to no project. */
export const loadForm = (): CalculatorForm => load(STORAGE_KEY) ?? EMPTY_FORM
export const saveForm = (form: CalculatorForm): void => save(STORAGE_KEY, form)

/** Changes to a saved calculation that are not saved yet, so that closing the app does not lose them. */
const draftKey = (calculationId: string) => `${STORAGE_KEY}.draft.${calculationId}`
export const loadDraft = (calculationId: string): CalculatorForm | null => load(draftKey(calculationId))
export const saveDraft = (calculationId: string, form: CalculatorForm): void => save(draftKey(calculationId), form)

export function removeDrafts(calculationIds: string[]): void {
  try {
    for (const id of calculationIds) localStorage.removeItem(draftKey(id))
  } catch {
    // Blocked storage has no drafts.
  }
}
