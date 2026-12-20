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

export interface Evaluation {
  /** What has to be filled in or corrected before there is a total. */
  missing: Section[]
  swatchUsed: boolean
  ribUsed: boolean
  /** The weight of the swatch does not fit its size and gauge. */
  oddSwatch: boolean
  /** In the order of the form. The size only needs the gauge, the yarn needs everything. */
  pieces: { measures: Measures | null; result: PieceResult | null }[]
  result: Result | null
}

const positive = (s: string): number | null => (parseDecimal(s) > 0 ? parseDecimal(s) : null)
/** Typed, but not a usable number. An empty field is only missing. */
export const isWrong = (s: string): boolean => s.trim() !== '' && positive(s) === null

/** A pattern has a factor to choose if it takes more yarn than plain, and the swatch does not show how much. */
export const hasFactor = (pattern: Pattern, swatch: Pattern | null): boolean =>
  (pattern === 'cables' || pattern === 'stranded') && pattern !== swatch

/** Whether the same was typed. The ids of the pieces do not count, because they are only made for the page. */
export function sameInputs(a: CalculatorForm, b: CalculatorForm): boolean {
  const same = (x: unknown, y: unknown): boolean => {
    if (typeof x !== 'object' || typeof y !== 'object' || x === null || y === null) return x === y
    const [left, right] = [x, y].map((o) => Object.entries(o).filter(([key]) => key !== 'id'))
    const other = new Map(right)
    return left!.length === other.size && left!.every(([key, value]) => other.has(key) && same(value, other.get(key)))
  }
  return same(a, b)
}

function readGauge({ stitches, rows }: { stitches: string; rows: string }) {
  const gauge = { stitches: positive(stitches), rows: positive(rows) }
  return gauge.stitches && gauge.rows ? { stitches: gauge.stitches, rows: gauge.rows } : null
}

function readPiece(form: PieceForm, swatch: Pattern | null): Piece | null {
  const width = positive(form.width)
  const height = positive(form.height)
  // A trapezoid may end in a point.
  const top = form.kind === 'trapezoid' ? parseDecimal(form.top) : 0
  const quantity = parseDecimal(form.quantity)
  const factor = hasFactor(form.pattern, swatch) ? parseDecimal(form.factor) : 1
  if (!width || !height || Number.isNaN(top)) return null
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return null
  if (!(factor > 0 && factor <= MAX_FACTOR)) return null
  return { shape: { kind: form.kind, width, top, height }, quantity, pattern: form.pattern, factor }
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

  const missing: Section[] = []
  if (!yarn) missing.push('yarn')
  if (!gauge) missing.push('gauge')
  if (ribUsed && !ribGauge) missing.push('ribGauge')
  // Never ignored silently: the result would change from measured to estimated.
  if (swatchUsed && !swatch) missing.push('swatch')
  if (!(percent >= 0 && percent <= 100)) missing.push('margin')
  const common: Omit<Calculation, 'pieces'> | null =
    missing.length === 0 && yarn && gauge ? { yarn, gauge, ribGauge, swatch, margin: percent / 100 } : null
  if (pieces.length === 0 || pieces.includes(null)) missing.push('pieces')

  const calculation = common && { ...common, pieces: pieces.filter((p) => p !== null) }
  return {
    missing,
    swatchUsed,
    ribUsed,
    oddSwatch: common !== null && swatch !== null && !isPlausible(swatchRatio(swatch, common)),
    pieces: pieces.map((piece) => {
      const own = piece?.pattern === 'rib' ? ribGauge : gauge
      return {
        measures: piece && own ? measure(piece.shape, own) : null,
        result: piece && calculation ? calculatePiece(piece, calculation) : null,
      }
    }),
    result: calculation && missing.length === 0 ? calculate(calculation) : null,
  }
}
