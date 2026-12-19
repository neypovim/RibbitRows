import type { Shape } from './shapes'
import { EASE, middle, type BodySize, type Fit, type HandSize } from './sizes'
import type { Pattern } from './yarn'

/** null is a size that has no source, so the user has to fill it in. */
type Size = number | null

/** A piece to start with. All of it can be changed afterwards. */
export interface PieceDraft {
  name: 'body' | 'hem' | 'sleeve' | 'cuff' | 'neckband' | 'band' | 'sides' | 'crown' | 'hand' | 'tip' | 'thumb' | 'scarf'
  kind: Shape['kind']
  width: Size
  top: Size
  height: Size
  quantity: number
  pattern: Pattern
}

const draft = (name: PieceDraft['name'], kind: Shape['kind'], width: Size, height: Size, more: Partial<PieceDraft> = {}): PieceDraft => ({
  name, kind, width, height, top: null, quantity: 1, pattern: 'plain', ...more,
})
const RIB = { pattern: 'rib' } as const
const round = (n: number) => Math.round(n * 10) / 10
/** What is left of a length after a part of it, or null if nothing is. */
const without = (length: number, part: Size): Size => (length - (part ?? 0) > 0 ? round(length - (part ?? 0)) : null)

export interface SweaterOptions {
  size: BodySize
  fit: Fit
  hem: Size
  cuff: Size
  /** Around the sleeve, just above the cuff. */
  wrist: Size
  neck: Size
  neckband: Size
}

/**
 * A sweater with dropped shoulders, where every piece is a simple shape:
 *   around the body = chest + ease
 *   sleeve length   = neck to wrist - half the width of the body, which is a quarter of the way around it
 *   sleeve top      = 2 x armhole depth
 * The neck opening is not taken off, so the body comes out slightly too large.
 */
export function sweater({ size, fit, hem, cuff, wrist, neck, neckband }: SweaterOptions): PieceDraft[] {
  const around = round(middle(size.chest) + EASE[fit])
  return [
    draft('hem', 'tube', around, hem, RIB),
    draft('body', 'tube', around, without(middle(size.length), hem)),
    draft('cuff', 'tube', wrist, cuff, { ...RIB, quantity: 2 }),
    draft('sleeve', 'trapezoid', wrist, without(middle(size.neckToWrist) - around / 4, cuff), { top: round(2 * middle(size.armholeDepth)), quantity: 2 }),
    draft('neckband', 'tube', neck, neckband, RIB),
  ]
}

/** The crown narrows to a point. */
export function hat({ around, band, sides, crown }: { around: number; band: Size; sides: Size; crown: Size }): PieceDraft[] {
  return [
    draft('band', 'tube', around, band, RIB),
    draft('sides', 'tube', around, sides),
    draft('crown', 'trapezoid', around, crown, { top: 0 }),
  ]
}

/** The straight part and the tip together are as long as the hand. */
export function mittens(options: { size: HandSize; cuff: Size; tip: Size; thumbAround: Size; thumb: Size }): PieceDraft[] {
  const { size, cuff, tip, thumbAround, thumb } = options
  return [
    draft('cuff', 'tube', size.around, cuff, { ...RIB, quantity: 2 }),
    draft('hand', 'tube', size.around, without(size.length, tip), { quantity: 2 }),
    draft('tip', 'trapezoid', size.around, tip, { top: 0, quantity: 2 }),
    draft('thumb', 'tube', thumbAround, thumb, { quantity: 2 }),
  ]
}

export const scarf = (): PieceDraft[] => [draft('scarf', 'rectangle', null, null)]
