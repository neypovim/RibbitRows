import { CROSS_STITCH_FIELDS, DEFAULT_CROSS_STITCH, type CrossStitchForm } from '../domain/calc/crossStitch'
import { MAX_TEXT } from '../domain/calc/form'

/** The last inputs, because the next chart is often for the same fabric. Belongs to this device. */
const STORAGE_KEY = 'cross-stitch-calculator'

/** Never fails: whatever is missing or damaged gets its usual value. */
export function parseCrossStitchForm(saved: string | null): CrossStitchForm {
  let data: unknown
  try {
    data = JSON.parse(saved ?? 'null')
  } catch {
    // Damaged.
  }
  const fields = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {}
  const form = { ...DEFAULT_CROSS_STITCH }
  for (const field of CROSS_STITCH_FIELDS) {
    const value = fields[field]
    if (typeof value === 'string') form[field] = value.slice(0, MAX_TEXT)
  }
  return form
}

export function loadCrossStitchForm(): CrossStitchForm {
  try {
    return parseCrossStitchForm(localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_CROSS_STITCH
  }
}

export function saveCrossStitchForm(form: CrossStitchForm): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(form))
  } catch {
    // Storage may be blocked or full. The calculator still works.
  }
}
