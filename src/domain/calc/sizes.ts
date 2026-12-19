/**
 * Body sizes in centimetres, from the charts of the Craft Yarn Council:
 * craftyarncouncil.com/standards (woman-size, man-size, head-circumference-chart, hand-size, body-sizing).
 * A range, like 91.5-96.5, is stored with both ends.
 */
type Range = readonly [number, number]
export const middle = ([from, to]: Range): number => (from + to) / 2

export interface BodySize {
  id: string
  chest: Range
  /** From the centre of the back of the neck to the wrist. */
  neckToWrist: Range
  /** From the neck down to where a sweater usually ends. */
  length: Range
  armholeDepth: Range
}

const size = (id: string, chest: Range, neckToWrist: Range, length: Range, armholeDepth: Range): BodySize => ({ id, chest, neckToWrist, length, armholeDepth })
/** The chart for women gives the length to the waist. The length chart adds 15 cm down to the hip. */
const toHip = (waist: number): Range => [waist + 15, waist + 15]

export const WOMEN: BodySize[] = [
  size('XS', [71, 76], [66, 68.5], toHip(42), [15.5, 16.5]),
  size('S', [81, 86], [68.5, 70], toHip(43), [16.5, 17.5]),
  size('M', [91.5, 96.5], [71, 72.5], toHip(43.5), [17.5, 19]),
  size('L', [101.5, 106.5], [73.5, 75], toHip(44.5), [19, 20.5]),
  size('XL', [111.5, 117], [73.5, 75], toHip(45), [20.5, 21.5]),
  size('2X', [122, 127], [76.5, 77.5], toHip(45.5), [21.5, 23]),
  size('3X', [132, 137], [77.5, 79], toHip(45.5), [23, 24]),
  size('4X', [142, 147], [80, 81.5], toHip(47), [24, 25.5]),
  size('5X', [152, 158], [80, 81.5], toHip(47), [25.5, 26.5]),
]

/** For men, the length in the chart already goes down to the hip. */
export const MEN: BodySize[] = [
  size('S', [86, 91.5], [81, 82.5], [58.5, 61], [21.5, 23]),
  size('M', [96.5, 101.5], [83.5, 85], [63.5, 66], [23, 24]),
  size('L', [106.5, 111.5], [86.5, 87.5], [66, 68.5], [24, 25.5]),
  size('XL', [116.5, 122], [89, 90], [71, 71], [25.5, 26]),
  size('2X', [127, 132], [91.5, 92.5], [73.5, 73.5], [28, 28]),
  size('3X', [137, 142], [94, 95], [76, 76], [29, 29]),
  size('4X', [147.5, 152], [96.5, 97.5], [76, 76], [30.5, 30.5]),
  size('5X', [157.5, 162.5], [99, 100.5], [79, 79], [32, 32]),
]

/** Added to the chest. The middle of each range; "oversized" is 15 cm or more, so it starts at 15. */
export const EASE = { veryClose: -7.5, close: 0, classic: 7.5, loose: 12.5, oversized: 15 } as const
export type Fit = keyof typeof EASE

export const HEADS: { id: 'women' | 'men'; around: Range }[] = [
  { id: 'women', around: [53, 58.5] },
  { id: 'men', around: [56, 61] },
]

export interface HandSize {
  id: string
  around: number
  /** From the wrist to the tip of the middle finger. */
  length: number
}
export const HANDS: Record<'women' | 'men', HandSize[]> = {
  women: [{ id: 'S', around: 18, length: 16 }, { id: 'M', around: 19, length: 16.5 }, { id: 'L', around: 20.5, length: 19 }],
  men: [{ id: 'S', around: 20.5, length: 19 }, { id: 'M', around: 21.5, length: 20 }, { id: 'L', around: 23.5, length: 21.5 }],
}
