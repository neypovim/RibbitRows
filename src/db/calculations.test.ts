import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { stubStorage } from '../../test-support/storage'
import { clearPieces, EMPTY_FORM, restorePieces, type CalculatorForm } from '../domain/calc/form'
import { FORMULA_VERSION } from '../domain/calc/yarn'
import { loadDraft, loadForm, saveDraft, saveForm } from '../platform/calculatorForms'
import { db } from './db'
import { addCalculation, createProject, createProjectWithCalculation, deleteCalculation, deleteProject, duplicateCalculation, renameCalculation, updateCalculation } from './repository'

const inputs: CalculatorForm = { ...EMPTY_FORM, yarn: { grams: '50', meters: '12,5' }, margin: 'abc' }
const other: CalculatorForm = { ...inputs, margin: '5' }

beforeEach(async () => {
  stubStorage()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => vi.unstubAllGlobals())

const changedAt = async (projectId: string) => (await db.projects.get(projectId))!.updatedAt

it('saves exactly what was typed, in the order of saving', async () => {
  const { id: projectId, updatedAt } = await createProject('Sweater', 'knitting')
  const body = await addCalculation(projectId, '  Body ', inputs)
  const trim = await addCalculation(projectId, 'Contrast', other)
  expect(await db.calculations.get(body)).toMatchObject({ projectId, name: 'Body', order: 0, inputs, formulaVersion: FORMULA_VERSION })
  expect(await db.calculations.get(trim)).toMatchObject({ order: 1, inputs: other })
  expect(await changedAt(projectId)).toBeGreaterThan(updatedAt)
})

it('needs a name and a project', async () => {
  const { id } = await createProject('Sweater', 'knitting')
  await expect(addCalculation(id, '  ', inputs)).rejects.toThrow()
  await expect(addCalculation('missing', 'Yarn', inputs)).rejects.toThrow()
  expect(await db.calculations.count()).toBe(0)
  const long = await addCalculation(id, 'x'.repeat(300), inputs)
  expect((await db.calculations.get(long))!.name).toHaveLength(100)
})

it('creates a project together with its calculation, or neither', async () => {
  const id = await createProjectWithCalculation('Hat', 'knitting', 'Yarn', inputs)
  const { projectId } = (await db.calculations.get(id))!
  expect(await db.projects.get(projectId)).toMatchObject({ name: 'Hat', craft: 'knitting' })
  expect(await db.localState.get(projectId)).toBeDefined()
  await expect(createProjectWithCalculation('Scarf', 'knitting', ' ', inputs)).rejects.toThrow()
  expect([await db.projects.count(), await db.localState.count(), await db.calculations.count()]).toEqual([1, 1, 1])
})

it('updates, renames and duplicates, and each counts as a change of the project', async () => {
  const id = await createProjectWithCalculation('Hat', 'knitting', 'Yarn', inputs)
  const { projectId } = (await db.calculations.get(id))!
  // As if it came from a newer app.
  await db.calculations.update(id, { formulaVersion: 99 })
  let last = await changedAt(projectId)
  const changed = async () => {
    const now = await changedAt(projectId)
    expect(now).toBeGreaterThan(last)
    last = now
  }
  await renameCalculation(id, 'Main')
  await changed()
  const copy = await duplicateCalculation(id, 'Main 2')
  await changed()
  expect(await db.calculations.get(copy)).toMatchObject({ projectId, name: 'Main 2', order: 1, inputs, formulaVersion: 99 })
  await updateCalculation(id, other)
  await changed()
  expect(await db.calculations.get(id)).toMatchObject({ name: 'Main', order: 0, inputs: other, formulaVersion: FORMULA_VERSION })
  expect((await db.calculations.get(copy))!.inputs).toEqual(inputs)
  await deleteCalculation(id)
  await changed()
  expect(await db.calculations.toCollection().primaryKeys()).toEqual([copy])
  await expect(updateCalculation(id, other)).rejects.toThrow()
  await expect(renameCalculation(id, 'x')).rejects.toThrow()
})

it('removes unsaved changes when a calculation is saved or deleted, and only then', async () => {
  const { id: projectId } = await createProject('Sweater', 'knitting')
  const [a, b, c] = [await addCalculation(projectId, 'A', inputs), await addCalculation(projectId, 'B', inputs), await addCalculation(projectId, 'C', inputs)]
  for (const id of [a, b, c]) saveDraft(id, other)
  await renameCalculation(a, 'New name')
  await duplicateCalculation(a, 'Copy')
  expect(loadDraft(a)).toEqual(other)
  await updateCalculation(a, other)
  await deleteCalculation(b)
  expect([loadDraft(a), loadDraft(b), loadDraft(c)]).toEqual([null, null, other])
})

it('removes calculations and their unsaved changes with the project, and leaves other projects alone', async () => {
  const gone = await createProject('Gone', 'knitting')
  const ids = [await addCalculation(gone.id, 'A', inputs), await addCalculation(gone.id, 'B', inputs)]
  const kept = await createProjectWithCalculation('Kept', 'knitting', 'Yarn', inputs)
  for (const id of [...ids, kept]) saveDraft(id, other)
  await deleteProject(gone.id)
  expect(await db.calculations.toCollection().primaryKeys()).toEqual([kept])
  expect([...ids, kept].map((id) => loadDraft(id) !== null)).toEqual([false, false, true])
})

it('does not touch saved calculations or their drafts when the calculator is cleared', async () => {
  const pieces: CalculatorForm['pieces'] = [{ id: 'saved-0', name: 'Back', kind: 'rectangle', width: '50', top: '', height: '60', quantity: '1', pattern: 'plain', factor: '1' }]
  const form = { ...inputs, pieces }
  const id = await createProjectWithCalculation('Hat', 'knitting', 'Yarn', form)
  saveDraft(id, { ...form, margin: '7' })
  saveForm(form)
  const before = [await db.projects.toArray(), await db.calculations.toArray()]

  saveForm(clearPieces(loadForm()))
  expect(loadForm()).toEqual({ ...form, pieces: [] })
  expect([await db.projects.toArray(), await db.calculations.toArray()]).toEqual(before)
  expect((await db.calculations.get(id))!.inputs).toEqual(form)
  expect(loadDraft(id)).toEqual({ ...form, margin: '7' })

  saveForm(restorePieces(loadForm(), pieces))
  expect(loadForm()).toEqual(form)
})
