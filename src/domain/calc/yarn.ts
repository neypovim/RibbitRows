import { density, measure, type Gauge, type Measures, type Shape } from './shapes'

/**
 * To be raised whenever the same inputs would give another result than before.
 * New kinds of inputs also need a new version of the backup file.
 */
export const FORMULA_VERSION = 1

/** How the formulas that a calculation was saved with compare with the ones of this app. Other calculators have their own version. */
export function formulaAge(version: number, current = FORMULA_VERSION): 'older' | 'current' | 'newer' {
  if (version === current) return 'current'
  return version < current ? 'older' : 'newer'
}

export const PATTERNS = ['plain', 'rib', 'cables', 'stranded'] as const
export type Pattern = (typeof PATTERNS)[number]

/**
 * How much more yarn a pattern takes than plain knitting, for the same area. Rules of thumb:
 *   cables    published figures go from 1.10 to 1.35 (knitrino.com, la-maille.com, artpatt.com)
 *   stranded  published figures go from 1.10 to 1.30 (la-maille.com, knitivy.com, artpatt.com)
 * Rib has no factor. It has its own gauge instead, which already counts its extra stitches.
 */
export const FACTORS: Record<Pattern, number> = { plain: 1, rib: 1, cables: 1.25, stranded: 1.2 }

/** What the label of one skein says. */
export interface Yarn {
  grams: number
  meters: number
}

export interface Swatch {
  width: number
  height: number
  grams: number
  pattern: Pattern
}

export interface Piece {
  shape: Shape
  quantity: number
  pattern: Pattern
  /** Compared with plain knitting. Not used for rib. */
  factor: number
}

/** Plain data, so that it can be stored. */
export interface Calculation {
  yarn: Yarn
  /** Of everything except rib. */
  gauge: Gauge
  /** Needed if a piece or the swatch is rib. */
  ribGauge: Gauge | null
  swatch: Swatch | null
  pieces: Piece[]
  /** 0.1 is 10%. */
  margin: number
}

/** A middle estimate, and one that should be enough. They are the same with a weighed swatch. */
export interface Estimate {
  minimum: number
  enough: number
}

/**
 * The length of yarn in one plain stitch, in metres, without a swatch.
 *
 * Munden (1959): the number of stitches depends only on the length l of one loop:
 *   stitches per cm2 = Ks / l2, so l = sqrt(Ks / stitches per cm2), in cm
 *   Ks = 21.6 for washed and dried fabric (UNIDO, Lodz Textile Seminars: Knitting, table 1)
 *   Ks = 23.9 is the highest in a list of later studies (NPTEL, Knitting Technology, module 5)
 *
 * A rule used by knitters gives more: yards = square inches x stitches per inch / 6.
 * In metric units, metres per cm2 = 0.06 x stitches per cm, so l = 6 / rows per cm.
 *
 * The middle estimate uses Ks = 21.6. The high one is the larger of the other two.
 */
export function estimatedStitch(gauge: Gauge): Estimate {
  const perCm2 = density(gauge)
  return {
    minimum: Math.sqrt(21.6 / perCm2) / 100,
    enough: Math.max(Math.sqrt(23.9 / perCm2), 6 / (gauge.rows / 10)) / 100,
  }
}

const gaugeOf = (pattern: Pattern, { gauge, ribGauge }: Pick<Calculation, 'gauge' | 'ribGauge'>): Gauge => {
  if (pattern !== 'rib') return gauge
  if (!ribGauge) throw new Error('Rib needs its own gauge')
  return ribGauge
}

/** Grams in one stitch of the swatch = weight / number of stitches in it. */
export function swatchStitch(swatch: Swatch, gauges: Pick<Calculation, 'gauge' | 'ribGauge'>): number {
  return swatch.grams / (swatch.width * swatch.height * density(gaugeOf(swatch.pattern, gauges)))
}

/**
 * The factor of a piece compared with the swatch, not with plain knitting: a cabled swatch already
 * weighs more, so a cabled piece gets no factor, and a plain piece gets less than the swatch.
 */
export function relativeFactor({ pattern, factor }: Pick<Piece, 'pattern' | 'factor'>, swatch: Pattern = 'plain'): number {
  if (pattern === swatch) return 1
  return (pattern === 'rib' ? 1 : factor) / FACTORS[swatch]
}

/**
 * Metres in one stitch of a piece.
 *
 * With a swatch: grams per stitch x metres per gram x relative factor. Counting stitches instead of
 * cm2 makes no difference for pieces with the gauge of the swatch, because grams per stitch x stitches
 * per cm2 = grams per cm2. It is right for rib too, where more stitches fit in 1 cm2.
 *
 * Without one: the estimated plain stitch x factor. A rib stitch is taken to be as long as a plain one.
 */
function pieceStitch(piece: Piece, calculation: Calculation): Estimate {
  const { swatch, yarn, gauge } = calculation
  if (swatch) {
    const meters = ((swatchStitch(swatch, calculation) * yarn.meters) / yarn.grams) * relativeFactor(piece, swatch.pattern)
    return { minimum: meters, enough: meters }
  }
  const plain = estimatedStitch(gauge)
  const factor = relativeFactor(piece)
  return { minimum: plain.minimum * factor, enough: plain.enough * factor }
}

/**
 * Skeins to buy = grams with the margin / grams in a skein, rounded up. The tolerance is for
 * rounding errors: 100 g + 10% is 110.00000000000001 g to a computer, but still 11 skeins of 10 g.
 */
export function skeinsFor(grams: number, margin: number, skein: number): number {
  return Math.ceil(((grams * (1 + margin)) / skein) * (1 - 1e-9))
}

export interface Amount {
  meters: number
  grams: number
}

export interface Purchase extends Amount {
  skeins: number
  /** Grams left over if the estimate is right and the margin is not needed. */
  leftover: number
}

export interface PieceResult extends Measures {
  /** For all copies of the piece. */
  minimum: Amount
  enough: Amount
}

export interface Result {
  pieces: PieceResult[]
  minimum: Purchase
  enough: Purchase
}

/** One piece. Its measures are for a single copy, its yarn for all of them. */
export function calculatePiece(piece: Piece, calculation: Calculation): PieceResult {
  const measures = measure(piece.shape, gaugeOf(piece.pattern, calculation))
  const stitch = pieceStitch(piece, calculation)
  const { yarn } = calculation
  const amount = (perStitch: number): Amount => {
    const meters = measures.stitches * piece.quantity * perStitch
    return { meters, grams: (meters * yarn.grams) / yarn.meters }
  }
  return { ...measures, minimum: amount(stitch.minimum), enough: amount(stitch.enough) }
}

export function calculate(calculation: Calculation): Result {
  const pieces = calculation.pieces.map((piece) => calculatePiece(piece, calculation))
  const total = (kind: 'minimum' | 'enough'): Purchase => {
    const meters = pieces.reduce((sum, p) => sum + p[kind].meters, 0)
    const grams = pieces.reduce((sum, p) => sum + p[kind].grams, 0)
    const skeins = skeinsFor(grams, calculation.margin, calculation.yarn.grams)
    return { meters, grams, skeins, leftover: skeins * calculation.yarn.grams - grams }
  }
  return { pieces, minimum: total('minimum'), enough: total('enough') }
}

/**
 * How much yarn the swatch has in a stitch, compared with the estimate for its gauge and pattern.
 * About 1 for a real swatch. Far from that, a number is probably wrong.
 */
export function swatchRatio(swatch: Swatch, { yarn, gauge, ribGauge }: Pick<Calculation, 'yarn' | 'gauge' | 'ribGauge'>): number {
  const meters = (swatchStitch(swatch, { gauge, ribGauge }) * yarn.meters) / yarn.grams
  return meters / (estimatedStitch(gauge).minimum * FACTORS[swatch.pattern])
}

/** Wide enough for loose and tight knitting, and for yarns that are heavier than their label says. */
export const isPlausible = (ratio: number): boolean => ratio > 0.65 && ratio < 1.5
