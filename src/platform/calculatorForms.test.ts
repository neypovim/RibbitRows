import { afterEach, expect, it, vi } from 'vitest'
import { stubStorage } from '../../test-support/storage'
import { EMPTY_FORM, swatchBasis, type CalculatorForm, type PieceForm } from '../domain/calc/form'
import { loadDraft, loadDraftBasis, loadForm, loadFormBasis, parseBasis, parseForm, removeDrafts, saveDraft, saveForm, serializeForm } from './calculatorForms'

const form: CalculatorForm = {
  yarn: { grams: '50', meters: '100' },
  gauge: { stitches: '20', rows: '28,5' },
  ribGauge: { stitches: '24', rows: '' },
  swatch: { width: '15', height: '15', grams: '12', pattern: 'cables' },
  margin: '15',
  pieces: [{ id: 'saved-0', name: 'Рукав', kind: 'trapezoid', width: '22', top: '36,5', height: '4', quantity: '2', pattern: 'stranded', factor: '1,2' }],
}
afterEach(() => vi.unstubAllGlobals())

const named = (pieces: PieceForm[]) => pieces.map((p) => [p.id, p.name])
const piece = (id: string, name: string, width = '50'): PieceForm => ({ ...form.pieces[0]!, id, name, width })

it('gives back what was saved, also half-typed numbers', () => {
  expect(parseForm(serializeForm(form))).toEqual(form)
})

it('starts empty without usable data', () => {
  for (const saved of [null, '', '{', 'null', '[]', '7', JSON.stringify({ version: 99, form })]) expect(parseForm(saved)).toEqual(EMPTY_FORM)
})

it('repairs damaged data and keeps the rest', () => {
  const damaged = { yarn: { grams: '50', meters: 7 }, gauge: null, swatch: { pattern: 'lace' }, pieces: [null, { name: 'Back', kind: 'circle', width: {} }] }
  const parsed = parseForm(JSON.stringify({ version: 1, form: damaged }))
  expect(parsed).toMatchObject({ yarn: { grams: '50', meters: '' }, gauge: EMPTY_FORM.gauge, swatch: EMPTY_FORM.swatch, margin: '10' })
  expect(parsed.pieces).toHaveLength(2)
  expect(parsed.pieces[1]).toMatchObject({ name: 'Back', kind: 'rectangle', width: '', quantity: '1', pattern: 'plain' })
  expect(new Set(parsed.pieces.map((p) => p.id)).size).toBe(2)
})

it('keeps drafts apart from each other and from the calculator without a project', () => {
  stubStorage()
  saveForm(form)
  saveDraft('a', { ...form, margin: '1' })
  saveDraft('b', { ...form, margin: '2' })
  expect([loadForm().margin, loadDraft('a')?.margin, loadDraft('b')?.margin]).toEqual(['15', '1', '2'])
  removeDrafts(['a', 'unknown'])
  expect([loadForm().margin, loadDraft('a'), loadDraft('b')?.margin]).toEqual(['15', null, '2'])
})

it('remembers what the swatch was entered for, apart from the inputs', () => {
  stubStorage()
  const basis = { ...swatchBasis(form), yarn: { grams: '100', meters: '400' } }
  saveForm(form, basis)
  saveDraft('a', form, basis)
  expect([loadForm(), loadDraft('a')]).toEqual([form, form])
  expect([loadFormBasis(), loadDraftBasis('a')]).toEqual([basis, basis])
  // As saved by an earlier version of the app, or damaged.
  expect(parseBasis(serializeForm(form))).toEqual(swatchBasis(form))
  for (const saved of [null, '{']) expect(parseBasis(saved)).toEqual(swatchBasis(EMPTY_FORM))
})

it('works without storage', () => {
  const blocked = () => {
    throw new Error('blocked')
  }
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked })
  expect(loadForm()).toEqual(EMPTY_FORM)
  expect(loadDraft('a')).toBeNull()
  expect(() => { saveForm(form); saveDraft('a', form); removeDrafts(['a']) }).not.toThrow()
})

it('keeps the ids of the pieces, also when one before them is deleted', () => {
  stubStorage()
  const pieces = [piece('back', 'Back'), piece('sleeve', 'Sleeve'), piece('saved-0', 'Hem')]
  saveDraft('a', { ...form, pieces })
  expect(named(loadDraft('a', pieces)!.pieces)).toEqual(named(pieces))
  saveDraft('a', { ...form, pieces: loadDraft('a', pieces)!.pieces.slice(1) })
  expect(named(loadDraft('a', pieces)!.pieces)).toEqual(named(pieces.slice(1)))
  saveForm({ ...form, pieces })
  expect(named(loadForm().pieces)).toEqual(named(pieces))
})

it('gives every piece an id of its own if one is missing or used twice', () => {
  const ids = parseForm(JSON.stringify({ version: 1, form: { ...form, pieces: [piece('a', 'A'), piece('a', 'B'), { name: 'C' }, piece('', 'D')] } })).pieces.map((p) => p.id)
  expect(ids[0]).toBe('a')
  expect(new Set(ids).size).toBe(4)
  expect(ids).not.toContain('')
})

it('finds the saved pieces again for a draft of version 0.4.0, whose ids were only positions', () => {
  const items = stubStorage()
  const saved = [piece('saved-0', 'Back'), piece('saved-1', 'Sleeve'), piece('x', 'Hem'), piece('y', ''), piece('z', '')]
  // The first one was deleted, the second one changed, and another one added. Two without a name cannot be told apart.
  const draft = [piece('saved-0', 'Sleeve', '60'), piece('saved-1', 'Hem'), piece('saved-2', '', '61'), piece('saved-3', 'Cuff')]
  items.set('yarn-calculator.draft.a', JSON.stringify({ version: 1, form: { ...form, pieces: draft } }))
  const { pieces } = loadDraft('a', saved)!
  expect(pieces.map((p) => p.name)).toEqual(['Sleeve', 'Hem', '', 'Cuff'])
  expect(pieces.map((p) => p.width)).toEqual(['60', '50', '61', '50'])
  expect(pieces.slice(0, 2).map((p) => p.id)).toEqual(['saved-1', 'x'])
  for (const { id } of pieces.slice(2)) expect(saved.map((p) => p.id)).not.toContain(id)
  // From then on, they stay.
  saveDraft('a', { ...form, pieces })
  expect(loadDraft('a', saved)!.pieces).toEqual(pieces)
})
