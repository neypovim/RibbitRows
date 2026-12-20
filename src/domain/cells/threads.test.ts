import { describe, expect, it } from 'vitest'
import { MAX_THREAD_CODE, type PaletteEntry } from '../types'
import { parseThread, sameThread, showCode, threadTotals } from './threads'

const withCode = (code: string) => ({ brand: 'dmc' as const, code })

describe('thread codes', () => {
  it('may be any short text, without spaces around it', () => {
    for (const code of ['310', '01', 'B5200', 'Blanc', 'Écru']) expect(parseThread(`  ${code} `)).toEqual(withCode(code))
    expect([parseThread(''), parseThread('   '), parseThread('1'.repeat(MAX_THREAD_CODE + 1))]).toEqual([null, null, null])
    expect(parseThread('1'.repeat(MAX_THREAD_CODE))).not.toBeNull()
  })
  it('are shown in capitals, and compared that way', () => {
    expect(showCode(withCode('Blanc'))).toBe('BLANC')
    expect(sameThread(withCode('b5200'), withCode('B5200'))).toBe(true)
    // Different threads.
    expect(sameThread(withCode('1'), withCode('01'))).toBe(false)
    expect([sameThread(withCode('1'), undefined), sameThread(undefined, undefined)]).toEqual([false, true])
  })
})

it('adds up the cells of colors with the same thread', () => {
  const entry = (id: string, code?: string): PaletteEntry => ({ id, name: '', color: '#000000', ...(code && { thread: withCode(code) }) })
  const palette = [entry('a', 'Blanc'), entry('b', '310'), entry('c'), entry('d', 'BLANC'), entry('e', '321')]
  expect(threadTotals(palette, [100, 5, 20, 3, 7, 0])).toEqual([
    { thread: withCode('Blanc'), colours: [1, 4], cells: 12 },
    { thread: withCode('310'), colours: [2], cells: 20 },
    { thread: withCode('321'), colours: [5], cells: 0 },
  ])
  expect(threadTotals([entry('c')], [0, 3])).toEqual([])
})
