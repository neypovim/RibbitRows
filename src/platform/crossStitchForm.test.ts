import { afterEach, expect, it, vi } from 'vitest'
import { stubStorage } from '../../test-support/storage'
import { DEFAULT_CROSS_STITCH } from '../domain/calc/crossStitch'
import { loadCrossStitchForm, parseCrossStitchForm, saveCrossStitchForm } from './crossStitchForm'

afterEach(() => vi.unstubAllGlobals())

it('remembers the last inputs, also half-typed ones', () => {
  stubStorage()
  expect(loadCrossStitchForm()).toEqual(DEFAULT_CROSS_STITCH)
  const form = { ...DEFAULT_CROSS_STITCH, fabricCount: '28', over: '2', waste: '' }
  saveCrossStitchForm(form)
  expect(loadCrossStitchForm()).toEqual(form)
})

it('replaces what is missing or damaged', () => {
  for (const saved of [null, '', '{', '5', '[]', 'null']) expect(parseCrossStitchForm(saved)).toEqual(DEFAULT_CROSS_STITCH)
  expect(parseCrossStitchForm('{"waste":10,"strands":"3","other":"x"}')).toEqual({ ...DEFAULT_CROSS_STITCH, strands: '3' })
})
