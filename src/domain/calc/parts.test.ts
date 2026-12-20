import { expect, it } from 'vitest'
import { SWEATER_INPUTS } from '../../../test-support/calculations'
import { EMPTY_FORM, type CalculatorForm, type PieceForm } from './form'
import { findPart, partsOf, stitchSpan } from './parts'

const [hem, body, sleeve] = SWEATER_INPUTS.pieces as [PieceForm, PieceForm, PieceForm]
const using = (...pieces: PieceForm[]): CalculatorForm => ({ ...SWEATER_INPUTS, pieces })

it('have rows, and stitches if every row has the same number', () => {
  expect(partsOf(SWEATER_INPUTS)).toEqual([
    // With the gauge of the rib.
    { pieceId: 'hem', name: 'Hem', copies: 1, rows: 18, castOn: 244, bindOff: 244, stitches: 244 },
    { pieceId: 'body', name: 'Body', copies: 1, rows: 147, castOn: 203, bindOff: 203, stitches: 203 },
    { pieceId: 'sleeve', name: 'Sleeve', copies: 2, rows: 116, castOn: 44, bindOff: 73 },
  ])
  const straight = partsOf(using({ ...sleeve, top: '22' }))[0]!
  expect(straight.stitches).toBe(44)
  expect(partsOf(using({ ...sleeve, top: '0' }))[0]).toMatchObject({ castOn: 44, bindOff: 0 })
})

it('say how many stitches they have from one end to the other', () => {
  const span = (piece: PieceForm) => stitchSpan(partsOf(using(piece))[0]!)?.replaceAll('\u00a0', ' ')
  expect(span(body)).toBe('203')
  expect(span(sleeve)).toBe('44 → 73')
  expect(span({ ...sleeve, width: '36.5', top: '22' })).toBe('73 → 44')
  expect(span({ ...sleeve, top: '22' })).toBe('44')
  // Too wide to count, but not to read.
  expect(span({ ...body, width: '5000' })).toBe('10000')
  // A point has no stitches at its end.
  expect(span({ ...sleeve, top: '0' })).toBeUndefined()
})

it('need the gauge and their size, but neither yarn nor swatch', () => {
  const bare = { ...EMPTY_FORM, gauge: SWEATER_INPUTS.gauge, pieces: [hem, body, sleeve] }
  expect(partsOf(bare).map((p) => p.pieceId)).toEqual(['body', 'sleeve'])
  expect(partsOf({ ...bare, gauge: EMPTY_FORM.gauge })).toEqual([])
})

it('are left out if their rows cannot be counted', () => {
  expect(partsOf(using({ ...body, height: '0.1' }, { ...body, id: 'long', height: '5000' }, { ...body, id: 'empty', height: '' }))).toEqual([])
  // Too wide to count stitches, but not rows.
  expect(partsOf(using({ ...body, width: '5000' }))[0]).not.toHaveProperty('stitches')
})

it('are found for a counter, or known to be gone', () => {
  expect(findPart(SWEATER_INPUTS, { pieceId: 'sleeve', copy: 2 })).toMatchObject({ rows: 116 })
  expect(findPart(SWEATER_INPUTS, { pieceId: 'sleeve', copy: 3 })).toBe('gone')
  expect(findPart(SWEATER_INPUTS, { pieceId: 'collar', copy: 1 })).toBe('gone')
  expect(findPart(using({ ...sleeve, height: '' }), { pieceId: 'sleeve', copy: 2 })).toBe('unknown')
  expect(findPart(using({ ...sleeve, quantity: '' }), { pieceId: 'sleeve', copy: 2 })).toBe('unknown')
})
