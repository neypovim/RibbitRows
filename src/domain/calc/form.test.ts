import { describe, expect, it } from 'vitest'
import { EMPTY_FORM, evaluate, hasFactor, isWrong, sameInputs, type CalculatorForm, type PieceForm } from './form'

const piece = (changes: Partial<PieceForm> = {}): PieceForm => ({
  id: 'p', name: 'Back', kind: 'rectangle', width: '50', top: '', height: '60', quantity: '1', pattern: 'plain', factor: '1', ...changes,
})
const form = (changes: Partial<CalculatorForm> = {}): CalculatorForm => ({
  ...EMPTY_FORM, yarn: { grams: '50', meters: '100' }, gauge: { stitches: '20', rows: '28' }, pieces: [piece()], ...changes,
})
const swatch = { width: '15', height: '15', grams: '12', pattern: 'plain' as const }

describe('the calculator form', () => {
  it('starts with everything missing that has no default', () => {
    expect(evaluate(EMPTY_FORM)).toMatchObject({ missing: ['yarn', 'gauge', 'pieces'], result: null, pieces: [] })
  })
  it('calculates as soon as everything is there', () => {
    const { missing, result, pieces } = evaluate(form())
    expect(missing).toEqual([])
    expect(result!.enough.grams).toBeCloseTo(180, 6)
    expect(pieces[0]!.result).toEqual(result!.pieces[0])
    expect(evaluate(form({ swatch })).result!.minimum.grams).toBeCloseTo(160, 6)
  })
  it('reads commas like points', () => {
    const comma = evaluate(form({ swatch: { ...swatch, width: '15,5' } })).result
    expect(comma).toEqual(evaluate(form({ swatch: { ...swatch, width: '15.5' } })).result)
    expect(comma).not.toBeNull()
  })
  it('gives the size of a piece before the yarn is known', () => {
    const { pieces, result } = evaluate(form({ yarn: { grams: '', meters: '' } }))
    expect(result).toBeNull()
    expect(pieces[0]).toMatchObject({ measures: { castOn: 100, rows: 168 }, result: null })
  })
  it('asks for the rib gauge only if something is rib', () => {
    expect(evaluate(form()).ribUsed).toBe(false)
    const rib = form({ pieces: [piece(), piece({ pattern: 'rib' })] })
    expect(evaluate(rib)).toMatchObject({ ribUsed: true, missing: ['ribGauge'], result: null })
    expect(evaluate({ ...rib, ribGauge: { stitches: '24', rows: '30' } }).missing).toEqual([])
    expect(evaluate(form({ swatch: { ...swatch, pattern: 'rib' } })).missing).toEqual(['ribGauge'])
  })
  it('does not ignore half a swatch', () => {
    expect(evaluate(form({ swatch: { ...swatch, grams: '' } }))).toMatchObject({ missing: ['swatch'], result: null })
  })
  it('gives no total while a piece is incomplete, but still the others', () => {
    const { missing, result, pieces } = evaluate(form({ pieces: [piece(), piece({ height: '' })] }))
    expect(missing).toEqual(['pieces'])
    expect(result).toBeNull()
    expect(pieces.map((p) => p.result !== null)).toEqual([true, false])
  })
  it('rejects numbers that make no sense', () => {
    const bad = [{ width: '0' }, { height: '-3' }, { quantity: '0' }, { quantity: '1.5' }, { kind: 'trapezoid' as const, top: '' }, { pattern: 'cables' as const, factor: '9' }]
    for (const changes of bad) expect(evaluate(form({ pieces: [piece(changes)] })).missing).toEqual(['pieces'])
    expect(evaluate(form({ margin: '' })).missing).toEqual(['margin'])
    expect(evaluate(form({ margin: '0' })).missing).toEqual([])
    expect(evaluate(form({ pieces: [piece({ kind: 'trapezoid', top: '0' })] })).missing).toEqual([])
    expect([isWrong(''), isWrong('12,5'), isWrong('abc'), isWrong('0')]).toEqual([false, false, true, true])
  })
  it('needs no factor for the pattern of the swatch', () => {
    expect([hasFactor('cables', null), hasFactor('cables', 'plain'), hasFactor('cables', 'cables'), hasFactor('rib', null)]).toEqual([true, true, false, false])
    const cabled = form({ swatch: { ...swatch, pattern: 'cables' }, pieces: [piece({ pattern: 'cables', factor: '' })] })
    expect(evaluate(cabled).result!.minimum.grams).toBeCloseTo(160, 6)
  })
  it('notices a swatch that cannot be right', () => {
    expect(evaluate(form({ swatch })).oddSwatch).toBe(false)
    expect(evaluate(form({ swatch: { ...swatch, grams: '120' } })).oddSwatch).toBe(true)
  })
})

describe('comparing inputs', () => {
  it('ignores the ids of the pieces and the order of the fields', () => {
    const { id: _, ...rest } = piece()
    expect(sameInputs(form(), form({ pieces: [{ ...rest, id: 'other' }] }))).toBe(true)
  })
  it('notices every other change', () => {
    expect(sameInputs(form(), form({ margin: '15' }))).toBe(false)
    expect(sameInputs(form(), form({ pieces: [piece({ width: '50,0' })] }))).toBe(false)
    expect(sameInputs(form(), form({ pieces: [] }))).toBe(false)
    expect(sameInputs(form(), form({ pieces: [piece(), piece()] }))).toBe(false)
    expect(sameInputs(form(), form({ swatch }))).toBe(false)
  })
})
