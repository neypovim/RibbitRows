import { parseDecimal } from '../decimal'
import { MAX_GRID, type CounterSource } from '../types'
import { evaluate, type CalculatorForm } from './form'

/** A piece of a yarn calculation whose size is known, as something to count. */
export interface Part {
  pieceId: string
  name: string
  /** How many of them are knitted. */
  copies: number
  rows: number
  castOn: number
  /** On the needles at the other end. */
  bindOff: number
  /** In every row. Left out for a part that is shaped: there, the rows with increases are up to the pattern. */
  stitches?: number
}

const countable = (n: number) => n >= 1 && n <= MAX_GRID

/** The parts of a calculation that can be counted. Neither yarn nor swatch is needed, only the size and the gauge. */
export function partsOf(form: CalculatorForm): Part[] {
  const { pieces } = evaluate(form)
  return form.pieces.flatMap((piece, i): Part[] => {
    const { measures } = pieces[i]!
    if (!measures || !countable(measures.rows)) return []
    const { castOn, rows } = measures
    const gauge = piece.pattern === 'rib' ? form.ribGauge : form.gauge
    const bindOff = piece.kind === 'trapezoid' ? Math.round((parseDecimal(piece.top) * parseDecimal(gauge.stitches)) / 10) : castOn
    const constant = castOn === bindOff && countable(castOn)
    return [{ pieceId: piece.id, name: piece.name.trim(), copies: parseDecimal(piece.quantity), rows, castOn, bindOff, ...(constant && { stitches: castOn }) }]
  })
}

/**
 * The stitches of a part to read, not to count: “203”, or “44 → 73” from the cast-on to the other end if it is
 * shaped. Null for a part that ends in a point: only its cast-on is worth showing.
 */
export function stitchSpan({ castOn, bindOff }: Pick<Part, 'castOn' | 'bindOff'>): string | null {
  if (bindOff === 0) return null
  // Never broken into two lines.
  return castOn === bindOff ? String(castOn) : `${castOn}\u00a0→\u00a0${bindOff}`
}

/** The part that a counter was started for. It is unknown while its numbers are not complete, which changes nothing. */
export function findPart(form: CalculatorForm, source: Pick<CounterSource, 'pieceId' | 'copy'>): Part | 'gone' | 'unknown' {
  if (!form.pieces.some((p) => p.id === source.pieceId)) return 'gone'
  const part = partsOf(form).find((p) => p.pieceId === source.pieceId)
  if (!part) return 'unknown'
  return source.copy > part.copies ? 'gone' : part
}
