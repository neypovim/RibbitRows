import { MAX_THREAD_CODE, type PaletteEntry, type Thread } from '../types'

/** The thread with a typed code, or null if there is no usable code. Whether the brand really has the code is not known. */
export function parseThread(typed: string): Thread | null {
  const code = typed.trim()
  return code !== '' && code.length <= MAX_THREAD_CODE ? { brand: 'dmc', code } : null
}

/** Codes are kept as they were typed, and shown in capitals. */
export const showCode = (thread: Thread) => thread.code.toUpperCase()

export const sameThread = (a: Thread | undefined, b: Thread | undefined) =>
  a === b || (a !== undefined && b !== undefined && a.brand === b.brand && showCode(a) === showCode(b))

export interface ThreadTotal {
  thread: Thread
  /** The numbers of the colors that use it. */
  colours: number[]
  cells: number
}

/** Every thread once, in the order of the palette. `counts` comes from `countCells`. */
export function threadTotals(palette: PaletteEntry[], counts: number[]): ThreadTotal[] {
  const totals: ThreadTotal[] = []
  palette.forEach(({ thread }, i) => {
    if (!thread) return
    const cells = counts[i + 1] ?? 0
    const known = totals.find((t) => sameThread(t.thread, thread))
    if (known) {
      known.colours.push(i + 1)
      known.cells += cells
    } else totals.push({ thread, colours: [i + 1], cells })
  })
  return totals
}
