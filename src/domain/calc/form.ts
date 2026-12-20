import { measure, type Measures, type Shape } from './shapes'
import {
  calculate, calculatePiece, isPlausible, swatchRatio,
  type Calculation, type Pattern, type Piece, type PieceResult, type Result,
} from './yarn'
import { parseDecimal } from '../decimal'

/** Everything as typed, so that half a number is not lost. */
export interface PieceForm {
  id: string
  name: string
  kind: Shape['kind']
  width: string
  top: string
  height: string
  quantity: string
  pattern: Pattern
  factor: string
}

export interface CalculatorForm {
  yarn: { grams: string; meters: string }
  gauge: { stitches: string; rows: string }
  ribGauge: { stitches: string; rows: string }
  swatch: { width: string; height: string; grams: string; pattern: Pattern }
  margin: string
  pieces: PieceForm[]
}

export const EMPTY_FORM: CalculatorForm = {
  yarn: { grams: '', meters: '' },
  gauge: { stitches: '', rows: '' },
  ribGauge: { stitches: '', rows: '' },
  swatch: { width: '', height: '', grams: '', pattern: 'plain' },
  margin: '10',
  pieces: [],
}

export const MAX_PIECES = 50
/** Longest text of any field. */
export const MAX_TEXT = 60
const MAX_FACTOR = 3
const MAX_QUANTITY = 99

export type Section = 'yarn' | 'gauge' | 'ribGauge' | 'swatch' | 'pieces' | 'margin'
export type SectionField =
  | 'grams' | 'meters' | 'stitches' | 'rows' | 'ribStitches' | 'ribRows' | 'swatchWidth' | 'swatchHeight' | 'swatchGrams' | 'percent'
/** The width has another name for every shape, as it has in the form. */
export type PieceField = 'width' | 'around' | 'widthStart' | 'widthEnd' | 'length' | 'quantity' | 'factor'

/** The fields of a section that are empty or wrong. There are none for the pieces: then there is no piece at all. */
export interface Missing {
  section: Section
  fields: SectionField[]
}

export interface EvaluatedPiece {
  /** The fields of the piece itself that are empty or wrong. */
  missing: PieceField[]
  /** The gauge of its pattern, if that is what its size is waiting for. */
  missingGauge: 'gauge' | 'ribGauge' | null
  measures: Measures | null
  result: PieceResult | null
}

export interface Evaluation {
  /** What has to be filled in or corrected outside of the pieces. */
  missing: Missing[]
  swatchUsed: boolean
  ribUsed: boolean
  /** The weight of the swatch does not fit its size and gauge. */
  oddSwatch: boolean
  /** In the order of the form. The size only needs the gauge, the yarn needs everything. */
  pieces: EvaluatedPiece[]
  /** Of the pieces that have a result. */
  result: Result | null
  /** There is a total, but some pieces are not in it. */
  partial: boolean
}

const positive = (s: string): number | null => (parseDecimal(s) > 0 ? parseDecimal(s) : null)
/** Typed, but not a usable number. An empty field is only missing. */
export const isWrong = (s: string): boolean => s.trim() !== '' && positive(s) === null

/** A pattern has a factor to choose if it takes more yarn than plain, and the swatch does not show how much. */
export const hasFactor = (pattern: Pattern, swatch: Pattern | null): boolean =>
  (pattern === 'cables' || pattern === 'stranded') && pattern !== swatch

/** Whether the same was typed. The ids of the pieces do not count: they are not typed. */
export function sameInputs(a: CalculatorForm, b: CalculatorForm): boolean {
  const same = (x: unknown, y: unknown): boolean => {
    if (typeof x !== 'object' || typeof y !== 'object' || x === null || y === null) return x === y
    const [left, right] = [x, y].map((o) => Object.entries(o).filter(([key]) => key !== 'id'))
    const other = new Map(right)
    return left!.length === other.size && left!.every(([key, value]) => other.has(key) && same(value, other.get(key)))
  }
  return same(a, b)
}

/** What was typed for a piece, whatever the order of its fields is. */
const contentOf = (piece: PieceForm) => JSON.stringify(Object.entries(piece).filter(([key]) => key !== 'id').sort(([a], [b]) => (a < b ? -1 : 1)))

/**
 * Gives pieces the ids of the saved ones that they come from, for a draft whose own ids mean nothing: up to
 * version 0.4.0, they were only the position in the list. A piece belongs to the one with the same content, or
 * else to the only one with its name. If that is not clear it gets a new id, because nothing may be linked to the wrong piece.
 */
export function adoptIds(pieces: PieceForm[], saved: PieceForm[]): PieceForm[] {
  const ids = new Map<PieceForm, string>()
  const match = (key: (piece: PieceForm) => string) => {
    const free = pieces.filter((p) => !ids.has(p))
    const left = saved.filter((s) => ![...ids.values()].includes(s.id))
    for (const piece of free) {
      const same = left.filter((s) => key(s) === key(piece))
      if (key(piece) !== '' && same.length === 1 && free.filter((p) => key(p) === key(piece)).length === 1) ids.set(piece, same[0]!.id)
    }
  }
  match(contentOf)
  match((piece) => piece.name.trim())
  return pieces.map((piece) => ({ ...piece, id: ids.get(piece) ?? crypto.randomUUID() }))
}

/** For a new calculation. The yarn, the gauges, the swatch and the margin are usually the same again. */
export const clearPieces = (form: CalculatorForm): CalculatorForm => ({ ...form, pieces: [] })

/** Undoes that. Whatever was typed in the meantime stays. */
export const restorePieces = (form: CalculatorForm, cleared: PieceForm[]): CalculatorForm => ({
  ...form, pieces: [...cleared, ...form.pieces].slice(0, MAX_PIECES),
})

/** The yarn and gauge that a swatch was entered for. */
export type SwatchBasis = Pick<CalculatorForm, 'yarn' | 'gauge' | 'ribGauge'>
export const swatchBasis = ({ yarn, gauge, ribGauge }: SwatchBasis): SwatchBasis => ({ yarn, gauge, ribGauge })

/** Numbers that were still missing when the swatch was entered belong to it too, once they are typed. */
export function settleBasis(basis: SwatchBasis, form: SwatchBasis): SwatchBasis {
  const settle = <T extends Record<string, string>>(old: T, now: T): T =>
    Object.fromEntries(Object.entries(old).map(([key, value]) => [key, positive(value) === null && positive(now[key]!) !== null ? now[key] : value])) as T
  const next = { yarn: settle(basis.yarn, form.yarn), gauge: settle(basis.gauge, form.gauge), ribGauge: settle(basis.ribGauge, form.ribGauge) }
  // The same object if nothing is new, so that nothing is drawn again.
  return JSON.stringify(next) === JSON.stringify(swatchBasis(basis)) ? basis : next
}

/** Whether the yarn or gauge has changed since the swatch was entered, so that it may be from another yarn. Only a hint. */
export function swatchOutdated(form: CalculatorForm, basis: SwatchBasis): boolean {
  if (![form.swatch.width, form.swatch.height, form.swatch.grams].every(positive)) return false
  const differs = <T extends Record<string, string>>(old: T, now: T) =>
    Object.keys(old).some((key) => {
      const [before, after] = [positive(old[key]!), positive(now[key]!)]
      return before !== null && after !== null && before !== after
    })
  return differs(basis.yarn, form.yarn) || differs(basis.gauge, form.gauge) || differs(basis.ribGauge, form.ribGauge)
}

function readGauge({ stitches, rows }: { stitches: string; rows: string }) {
  const gauge = { stitches: positive(stitches), rows: positive(rows) }
  return gauge.stitches && gauge.rows ? { stitches: gauge.stitches, rows: gauge.rows } : null
}

const WIDTH = { rectangle: 'width', tube: 'around', trapezoid: 'widthStart' } as const

function readPiece(form: PieceForm, swatch: Pattern | null): { piece: Piece | null; missing: PieceField[] } {
  const width = positive(form.width)
  const height = positive(form.height)
  // A trapezoid may end in a point.
  const top = form.kind === 'trapezoid' ? parseDecimal(form.top) : 0
  const quantity = parseDecimal(form.quantity)
  const factor = hasFactor(form.pattern, swatch) ? parseDecimal(form.factor) : 1
  const missing: PieceField[] = []
  if (!width) missing.push(WIDTH[form.kind])
  if (Number.isNaN(top)) missing.push('widthEnd')
  if (!height) missing.push('length')
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) missing.push('quantity')
  if (!(factor > 0 && factor <= MAX_FACTOR)) missing.push('factor')
  const piece = width && height && missing.length === 0 ? { shape: { kind: form.kind, width, top, height }, quantity, pattern: form.pattern, factor } : null
  return { piece, missing }
}

export function evaluate(form: CalculatorForm): Evaluation {
  const sides = [form.swatch.width, form.swatch.height, form.swatch.grams]
  const swatchUsed = sides.some((s) => s.trim() !== '')
  const swatchPattern = swatchUsed ? form.swatch.pattern : null
  const ribUsed = swatchPattern === 'rib' || form.pieces.some((p) => p.pattern === 'rib')

  const grams = positive(form.yarn.grams)
  const meters = positive(form.yarn.meters)
  const yarn = grams && meters ? { grams, meters } : null
  const gauge = readGauge(form.gauge)
  const ribGauge = readGauge(form.ribGauge)
  const [width, height, weight] = sides.map(positive)
  const swatch = width && height && weight ? { width, height, grams: weight, pattern: form.swatch.pattern } : null
  const percent = parseDecimal(form.margin)
  const pieces = form.pieces.map((p) => readPiece(p, swatchPattern))

  const missing: Missing[] = []
  const need = (section: Section, fields: Partial<Record<SectionField, string>>) =>
    missing.push({ section, fields: (Object.keys(fields) as SectionField[]).filter((key) => positive(fields[key]!) === null) })
  if (!yarn) need('yarn', form.yarn)
  if (!gauge) need('gauge', form.gauge)
  if (ribUsed && !ribGauge) need('ribGauge', { ribStitches: form.ribGauge.stitches, ribRows: form.ribGauge.rows })
  // Never ignored silently: the result would change from measured to estimated.
  if (swatchUsed && !swatch) need('swatch', { swatchWidth: form.swatch.width, swatchHeight: form.swatch.height, swatchGrams: form.swatch.grams })
  if (!(percent >= 0 && percent <= 100)) missing.push({ section: 'margin', fields: ['percent'] })
  // Without the rib gauge only the rib pieces are left out, unless everything is calculated from a rib swatch.
  const blocked = missing.some((m) => m.section !== 'ribGauge') || (swatchPattern === 'rib' && !ribGauge)
  const common: Omit<Calculation, 'pieces'> | null =
    !blocked && yarn && gauge ? { yarn, gauge, ribGauge, swatch, margin: percent / 100 } : null
  if (pieces.length === 0) missing.push({ section: 'pieces', fields: [] })

  const complete = pieces.flatMap(({ piece }) => (piece && (piece.pattern !== 'rib' || ribGauge) ? piece : []))
  const calculation = common && { ...common, pieces: complete }
  return {
    missing,
    swatchUsed,
    ribUsed,
    oddSwatch: common !== null && swatch !== null && !isPlausible(swatchRatio(swatch, common)),
    pieces: pieces.map(({ piece, missing: fields }, i) => {
      const rib = form.pieces[i]!.pattern === 'rib'
      const own = rib ? ribGauge : gauge
      return {
        missing: fields,
        missingGauge: own ? null : rib ? 'ribGauge' : 'gauge',
        measures: piece && own ? measure(piece.shape, own) : null,
        result: piece && own && calculation ? calculatePiece(piece, calculation) : null,
      }
    }),
    result: calculation && complete.length > 0 ? calculate(calculation) : null,
    partial: calculation !== null && complete.length > 0 && complete.length < pieces.length,
  }
}
