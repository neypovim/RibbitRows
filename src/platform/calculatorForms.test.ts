import { afterEach, expect, it, vi } from 'vitest'
import { stubStorage } from '../../test-support/storage'
import { EMPTY_FORM, swatchBasis, type CalculatorForm } from '../domain/calc/form'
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
