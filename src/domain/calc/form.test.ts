import { describe, expect, it } from 'vitest'
import { clearPieces, EMPTY_FORM, evaluate, hasFactor, isWrong, MAX_PIECES, restorePieces, sameInputs, settleBasis, swatchBasis, swatchOutdated, type CalculatorForm, type PieceField, type PieceForm } from './form'

const piece = (changes: Partial<PieceForm> = {}): PieceForm => ({
  id: 'p', name: 'Back', kind: 'rectangle', width: '50', top: '', height: '60', quantity: '1', pattern: 'plain', factor: '1', ...changes,
})
const form = (changes: Partial<CalculatorForm> = {}): CalculatorForm => ({
  ...EMPTY_FORM, yarn: { grams: '50', meters: '100' }, gauge: { stitches: '20', rows: '28' }, pieces: [piece()], ...changes,
})
const sections = (f: CalculatorForm) => evaluate(f).missing.map((m) => m.section)
const swatch = { width: '15', height: '15', grams: '12', pattern: 'plain' as const }

describe('the calculator form', () => {
  it('starts with everything missing that has no default', () => {
    expect(sections(EMPTY_FORM)).toEqual(['yarn', 'gauge', 'pieces'])
    expect(evaluate(EMPTY_FORM)).toMatchObject({ result: null, pieces: [] })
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
    expect(evaluate(rib)).toMatchObject({ ribUsed: true, missing: [{ section: 'ribGauge', fields: ['ribStitches', 'ribRows'] }] })
    expect(evaluate({ ...rib, ribGauge: { stitches: '24', rows: '30' } }).missing).toEqual([])
    expect(sections(form({ swatch: { ...swatch, pattern: 'rib' } }))).toEqual(['ribGauge'])
  })
  it('tells a missing gauge from missing sizes', () => {
    const hem = piece({ name: 'Hem', kind: 'tube', width: '106,5', height: '10', pattern: 'rib' })
    const ribGauge = { stitches: '24', rows: '30' }
    // Complete, but the main gauge does not count for rib.
    expect(evaluate(form({ pieces: [hem] }))).toMatchObject({ pieces: [{ missing: [], missingGauge: 'ribGauge', measures: null }], result: null })
    expect(evaluate(form({ pieces: [hem], ribGauge })).result!.enough.skeins).toBe(2)
    // Without the main gauge, the size of rib is known but not its yarn.
    const { missing, pieces, result } = evaluate(form({ pieces: [hem, piece()], ribGauge, gauge: { stitches: '20', rows: '' } }))
    expect(missing).toEqual([{ section: 'gauge', fields: ['rows'] }])
    expect(pieces).toMatchObject([{ missing: [], missingGauge: null, measures: { castOn: 256 } }, { missing: [], missingGauge: 'gauge', measures: null }])
    expect(result).toBeNull()
  })
  it('names the missing yarn data', () => {
    const { missing, result, pieces } = evaluate(form({ yarn: { grams: '50', meters: '' } }))
    expect(missing).toEqual([{ section: 'yarn', fields: ['meters'] }])
    expect(result).toBeNull()
    expect(pieces[0]).toMatchObject({ missing: [], missingGauge: null })
  })
  it('does not ignore half a swatch', () => {
    expect(evaluate(form({ swatch: { ...swatch, grams: '' } }))).toMatchObject({ missing: [{ section: 'swatch', fields: ['swatchGrams'] }], result: null })
  })
  it('counts the complete pieces, and says that the total is partial', () => {
    const { missing, result, partial, pieces } = evaluate(form({ pieces: [piece({ height: '' }), piece()] }))
    expect(missing).toEqual([])
    expect(pieces.map((p) => p.missing)).toEqual([['length'], []])
    expect(pieces.map((p) => p.result !== null)).toEqual([false, true])
    expect(partial).toBe(true)
    expect(result).toEqual(evaluate(form()).result)
  })
  it('is not partial with all pieces, and has no total with none', () => {
    const all = evaluate(form({ pieces: [piece(), piece()] }))
    expect(all.partial).toBe(false)
    expect(all.result!.enough.grams).toBeCloseTo(360, 6)
    expect(evaluate(form({ pieces: [piece({ height: '' })] }))).toMatchObject({ result: null, partial: false })
  })
  it('leaves out only the rib pieces without a rib gauge, unless the swatch is rib', () => {
    const pieces = [piece({ pattern: 'rib' }), piece()]
    const { result, partial, pieces: evaluated } = evaluate(form({ pieces }))
    expect(partial).toBe(true)
    expect(result).toEqual(evaluate(form()).result)
    expect(evaluated.map((p) => [p.missingGauge, p.result !== null])).toEqual([['ribGauge', false], [null, true]])
    expect(evaluate(form({ pieces, swatch: { ...swatch, pattern: 'rib' } }))).toMatchObject({ result: null, partial: false })
  })
  it('rejects numbers that make no sense', () => {
    const bad: [Partial<PieceForm>, PieceField][] = [
      [{ width: '0' }, 'width'], [{ kind: 'tube', width: '' }, 'around'], [{ kind: 'trapezoid', width: '', top: '0' }, 'widthStart'],
      [{ kind: 'trapezoid', top: '' }, 'widthEnd'], [{ height: '-3' }, 'length'], [{ quantity: '0' }, 'quantity'], [{ quantity: '1.5' }, 'quantity'],
      [{ pattern: 'cables', factor: '9' }, 'factor'],
    ]
    for (const [changes, field] of bad) {
      const { pieces, result } = evaluate(form({ pieces: [piece(changes)] }))
      expect(pieces[0]).toMatchObject({ missing: [field], missingGauge: null, measures: null })
      expect(result).toBeNull()
    }
    expect(evaluate(form({ margin: '' })).missing).toEqual([{ section: 'margin', fields: ['percent'] }])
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

describe('a swatch from another yarn', () => {
  const before = form({ swatch })
  const basis = swatchBasis(before)

  it('is suspected when a number of the yarn or a gauge changes', () => {
    expect(swatchOutdated(before, basis)).toBe(false)
    expect(swatchOutdated({ ...before, yarn: { grams: '50', meters: '200' } }, basis)).toBe(true)
    expect(swatchOutdated({ ...before, gauge: { stitches: '24', rows: '28' } }, basis)).toBe(true)
    const rib = { ...before, ribGauge: { stitches: '24', rows: '30' } }
    expect(swatchOutdated({ ...rib, ribGauge: { stitches: '26', rows: '30' } }, swatchBasis(rib))).toBe(true)
  })
  it('is not suspected without a complete swatch, for other changes, or for the same number', () => {
    const yarn = { grams: '100', meters: '200' }
    expect(swatchOutdated(form({ yarn }), basis)).toBe(false)
    expect(swatchOutdated(form({ yarn, swatch: { ...swatch, grams: '' } }), basis)).toBe(false)
    expect(swatchOutdated({ ...before, margin: '20', pieces: [] }, basis)).toBe(false)
    expect(swatchOutdated({ ...before, gauge: { stitches: '20,0', rows: '28' } }, basis)).toBe(false)
    expect(swatchOutdated({ ...before, gauge: { stitches: '', rows: '28' } }, basis)).toBe(false)
  })
  it('takes numbers that were typed after the swatch as its own, but no changed ones', () => {
    const early = swatchBasis(form({ swatch, yarn: { grams: '50', meters: '' } }))
    const settled = settleBasis(early, before)
    expect(settled).toEqual(basis)
    expect(settleBasis(settled, { ...before, yarn: { grams: '100', meters: '200' } })).toBe(settled)
  })
  it('does not change the calculation', () => {
    const changed = { ...before, yarn: { grams: '50', meters: '200' } }
    expect(swatchOutdated(changed, basis)).toBe(true)
    // The weight of a stitch comes from the swatch, so the grams are the same.
    expect(evaluate(changed).result!.minimum.grams).toBeCloseTo(160, 6)
  })
})

describe('clearing the pieces', () => {
  const before = form({ swatch, ribGauge: { stitches: '24', rows: '30' }, margin: '15', pieces: [piece({ id: 'a' }), piece({ id: 'b', height: '' })] })

  it('drops the pieces and the result, and keeps yarn, gauges, swatch and margin', () => {
    const cleared = clearPieces(before)
    expect(cleared).toEqual({ ...before, pieces: [] })
    expect(evaluate(cleared)).toMatchObject({ missing: [{ section: 'pieces', fields: [] }], pieces: [], result: null, partial: false })
    expect(before.pieces).toHaveLength(2)
  })
  it('brings back exactly what was there', () => {
    expect(restorePieces(clearPieces(before), before.pieces)).toEqual(before)
  })
  it('keeps what was typed between clearing and undoing', () => {
    const typed = { ...clearPieces(before), margin: '5', pieces: [piece({ id: 'new' })] }
    const restored = restorePieces(typed, before.pieces)
    expect(restored.margin).toBe('5')
    expect(restored.pieces.map((p) => p.id)).toEqual(['a', 'b', 'new'])
    expect(restorePieces(typed, Array.from({ length: MAX_PIECES }, () => piece())).pieces).toHaveLength(MAX_PIECES)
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
