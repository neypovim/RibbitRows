import { adoptIds, EMPTY_FORM, MAX_PIECES, MAX_TEXT, swatchBasis, type CalculatorForm, type PieceForm, type SwatchBasis } from '../domain/calc/form'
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
  const used = new Set<string>()
  /** Counters are linked to the pieces of a saved calculation by these ids, so they must never change. */
  const ownId = (value: unknown): string => {
    const id = typeof value === 'string' && value !== '' && !used.has(value) ? value : crypto.randomUUID()
    used.add(id)
    return id
  }
  const pieces = (Array.isArray(form.pieces) ? form.pieces : []).slice(0, MAX_PIECES).map((value): PieceForm => {
    const p = fields(value)
    return {
      id: ownId(p.id),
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

export const serializeForm = (form: CalculatorForm, swatchFor?: SwatchBasis): string => JSON.stringify({ version: VERSION, form, swatchFor, keepsIds: true })

function keepsIds(saved: string): boolean {
  try {
    return fields(JSON.parse(saved)).keepsIds === true
  } catch {
    return false
  }
}

/** What the swatch was entered for. Inputs from before this was remembered count as they are. */
export function parseBasis(saved: string | null): SwatchBasis {
  const form = parseForm(saved)
  try {
    const data = fields(JSON.parse(saved ?? 'null'))
    if (data.swatchFor) return swatchBasis(parseForm(JSON.stringify({ version: data.version, form: data.swatchFor })))
  } catch {
    // Damaged, and so is the form.
  }
  return swatchBasis(form)
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function load(key: string): CalculatorForm | null {
  const saved = read(key)
  return saved === null ? null : parseForm(saved)
}

function save(key: string, form: CalculatorForm, swatchFor?: SwatchBasis): void {
  try {
    localStorage.setItem(key, serializeForm(form, swatchFor))
  } catch {
    // Storage may be blocked or full. The calculator still works, but only until the page is closed.
  }
}

/** The last inputs of the calculator that belongs to no project. */
export const loadForm = (): CalculatorForm => load(STORAGE_KEY) ?? EMPTY_FORM
export const loadFormBasis = (): SwatchBasis => parseBasis(read(STORAGE_KEY))
export const saveForm = (form: CalculatorForm, swatchFor?: SwatchBasis): void => save(STORAGE_KEY, form, swatchFor)

/** Changes to a saved calculation that are not saved yet, so that closing the app does not lose them. */
const draftKey = (calculationId: string) => `${STORAGE_KEY}.draft.${calculationId}`
/** The pieces keep the ids that they have in the saved calculation, also in a draft from before ids were kept. */
export function loadDraft(calculationId: string, saved: PieceForm[] = []): CalculatorForm | null {
  const text = read(draftKey(calculationId))
  if (text === null) return null
  const form = parseForm(text)
  return keepsIds(text) ? form : { ...form, pieces: adoptIds(form.pieces, saved) }
}
export const loadDraftBasis = (calculationId: string): SwatchBasis => parseBasis(read(draftKey(calculationId)))
export const saveDraft = (calculationId: string, form: CalculatorForm, swatchFor?: SwatchBasis): void => save(draftKey(calculationId), form, swatchFor)

export function removeDrafts(calculationIds: string[]): void {
  try {
    for (const id of calculationIds) localStorage.removeItem(draftKey(id))
  } catch {
    // Blocked storage has no drafts.
  }
}
