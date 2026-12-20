import { CROSS_STITCH_FIELDS, type CountLine, type CrossStitchForm } from '../calc/crossStitch'
import { MAX_PIECES, MAX_TEXT, type CalculatorForm, type PieceForm } from '../calc/form'
import { KINDS } from '../calc/shapes'
import { PATTERNS } from '../calc/yarn'
import { parseThread } from '../cells/threads'
import { isValidQuad } from '../grid/quad'
import { counterGrid, fitCounter } from '../progress/counter'
import type { Chart, ChartCells, ChartImage, Counter, CounterSource, PaletteEntry, Point, Progress, Project, Quad, RowMark, SavedCalculation, Thread, ThreadLine } from '../types'
import { MAX_CALCULATION_NAME, MAX_COUNTER_NAME, MAX_CELLS, MAX_CELLS_SIDE, MAX_CROSSES, MAX_GRID, MAX_MARKS, MAX_MARK_TEXT, MAX_PALETTE, MAX_RATIO, MAX_THREAD_LINES, MAX_THREAD_NAME, MIN_RATIO } from '../types'
import { fromBase64, pack, toBase64, unpack } from './bytes'

/** Version 1 only had charts with an image. Version 2 added `source` and `cells`, version 3 `calculations`, version 4 `marks` of charts, version 5 `thread` of colors and `threads` of charts, and `kind` of calculations, version 6 `counters`. */
export const SCHEMA_VERSION = 6
/** Written if there are no counters. */
const WITHOUT_COUNTERS = 5
/** Written if there is nothing for embroidery, and the next one if there are no marks either, so that older apps can still read the file. */
const WITHOUT_THREADS = 4
const WITHOUT_MARKS = 3
const FORMAT = 'ribbit-rows-project'
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

export interface ProjectBundle {
  project: Project
  charts: Chart[]
  images: ChartImage[]
  progress: Progress[]
  cells: ChartCells[]
  calculations: SavedCalculation[]
  counters: Counter[]
}

export class TransferError extends Error {
  constructor(readonly code: 'invalid' | 'newer' | 'exists' | 'changed', detail = '') {
    super(`${code} ${detail}`.trim())
  }
}

export async function serializeProject(bundle: ProjectBundle, exportedAt: number): Promise<Blob> {
  const images = await Promise.all(
    bundle.images.map(async ({ blob, ...image }) => ({ ...image, data: toBase64(new Uint8Array(await blob.arrayBuffer())) })),
  )
  const cells = await Promise.all(
    bundle.cells.map(async ({ data, ...rest }) => ({ ...rest, ...(await pack(data)) })),
  )
  // An older app would drop what it does not know without a word. A newer version makes it ask for an update instead.
  const embroidery =
    bundle.calculations.some((c) => c.kind) ||
    bundle.cells.some((c) => c.palette.some((e) => e.thread)) ||
    bundle.charts.some((c) => c.source === 'image' && c.threads?.length)
  const { counters, ...others } = bundle
  const schemaVersion = counters.length > 0
    ? SCHEMA_VERSION
    : embroidery
      ? WITHOUT_COUNTERS
      : bundle.charts.some((c) => c.marks?.length)
        ? WITHOUT_THREADS
        : WITHOUT_MARKS
  const file = { format: FORMAT, schemaVersion, exportedAt, ...others, images, cells, ...(counters.length > 0 && { counters }) }
  return new Blob([JSON.stringify(file)], { type: 'application/json' })
}

// The file may come from anywhere, so every field is checked and unknown ones are dropped.

type Json = Record<string, unknown>

function check(ok: boolean, what: string): asserts ok {
  if (!ok) throw new TransferError('invalid', what)
}
function object(v: unknown, what: string): Json {
  check(typeof v === 'object' && v !== null && !Array.isArray(v), what)
  return v as Json
}
function list(v: unknown, what: string): Json[] {
  check(Array.isArray(v), what)
  return v.map((item) => object(item, what))
}
function text(o: Json, key: string): string {
  const v = o[key]
  check(typeof v === 'string' && v !== '', key)
  return v
}
function integer(o: Json, key: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const v = o[key]
  check(Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max, key)
  return v as number
}
function oneOf<const T extends string>(o: Json, key: string, options: readonly T[]): T {
  const v = o[key]
  check(options.includes(v as T), key)
  return v as T
}
function flag(o: Json, key: string): boolean {
  const v = o[key]
  check(typeof v === 'boolean', key)
  return v
}

function parseCrop(v: unknown): Quad {
  const points = list(v, 'crop').map((p): Point => {
    const { x, y } = p
    check(typeof x === 'number' && typeof y === 'number' && x >= 0 && x <= 1 && y >= 0 && y <= 1, 'crop')
    return { x, y }
  })
  check(points.length === 4, 'crop')
  check(isValidQuad(points as Quad), 'crop')
  return points as Quad
}

/** Not only in version 4: an older app keeps marks it does not know, and exports them with its own version. */
function parseMarks(v: unknown): RowMark[] {
  if (v === undefined) return []
  const marks = list(v, 'marks').map((m): RowMark => {
    const base = { id: text(m, 'id'), text: text(m, 'text') }
    check(base.text.length <= MAX_MARK_TEXT, 'mark text')
    check((m.row === undefined) !== (m.every === undefined), 'kind of mark')
    // Not compared with the rows of the chart, which may have become fewer.
    if (m.row !== undefined) return { ...base, row: integer(m, 'row', 1, MAX_GRID) }
    const from = integer(m, 'from', 1, MAX_GRID)
    const repeating = { ...base, every: integer(m, 'every', 2, MAX_GRID), from }
    return m.to === undefined ? repeating : { ...repeating, to: integer(m, 'to', from, MAX_GRID) }
  })
  check(marks.length <= MAX_MARKS, 'number of marks')
  check(new Set(marks.map((m) => m.id)).size === marks.length, 'duplicate mark id')
  return marks
}

function parseImageData(data: string, type: string): Blob {
  try {
    return new Blob([fromBase64(data)], { type })
  } catch {
    throw new TransferError('invalid', 'image data')
  }
}

/** Like marks, read from any version. */
function parseThreadField(v: unknown): Thread | undefined {
  if (v === undefined) return undefined
  const o = object(v, 'thread')
  const code = text(o, 'code')
  const thread = parseThread(code)
  check(thread !== null && thread.code === code, 'thread code')
  return thread
}

function parseThreadLines(v: unknown): ThreadLine[] {
  if (v === undefined) return []
  const lines = list(v, 'threads').map((l): ThreadLine => {
    const { name } = l
    check(typeof name === 'string' && name.length <= MAX_THREAD_NAME, 'thread name')
    const thread = parseThreadField(l.thread)
    check(name !== '' || thread !== undefined, 'thread')
    return { id: text(l, 'id'), name, ...(thread && { thread }), count: integer(l, 'count', 0, MAX_CROSSES) }
  })
  check(lines.length <= MAX_THREAD_LINES, 'number of threads')
  check(new Set(lines.map((l) => l.id)).size === lines.length, 'duplicate thread id')
  return lines
}

const isColour = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v)

function parsePalette(v: unknown): PaletteEntry[] {
  const palette = list(v, 'palette').map((e): PaletteEntry => {
    const { name, color, symbol } = e
    check(typeof name === 'string' && name.length <= 100, 'palette name')
    check(color === undefined || isColour(color), 'color')
    check(symbol === undefined || (typeof symbol === 'string' && symbol !== '' && symbol.length <= 8), 'symbol')
    check(color !== undefined || symbol !== undefined, 'palette entry')
    const thread = parseThreadField(e.thread)
    return { id: text(e, 'id'), name, ...(color !== undefined && { color }), ...(symbol !== undefined && { symbol }), ...(thread && { thread }) }
  })
  check(palette.length <= MAX_PALETTE, 'palette size')
  check(new Set(palette.map((e) => e.id)).size === palette.length, 'duplicate palette id')
  return palette
}

async function parseCells(c: Json, charts: Chart[]): Promise<ChartCells> {
  const chart = charts.find((x) => x.id === c.chartId)
  check(chart?.source === 'cells', 'cells chart')
  check(c.projectId === chart.projectId, 'cells project')
  const palette = parsePalette(c.palette)
  const encoding = oneOf(c, 'encoding', ['deflate', 'raw'])
  let data: ChartCells['data']
  try {
    data = await unpack(text(c, 'data'), encoding, chart.rows * chart.stitches)
  } catch {
    throw new TransferError('invalid', 'cells data')
  }
  check(data.every((n) => n <= palette.length), 'cell color')
  return { chartId: chart.id, projectId: chart.projectId, palette, data }
}

/** What was typed may be empty or make no sense yet, as in the app itself. It only has to be short text. */
function typed(o: Json, key: string): string {
  const v = o[key]
  check(typeof v === 'string' && v.length <= MAX_TEXT, key)
  return v
}

function parseInputs(f: Json): CalculatorForm {
  const yarn = object(f.yarn, 'yarn')
  const gauge = object(f.gauge, 'gauge')
  const ribGauge = object(f.ribGauge, 'ribGauge')
  const swatch = object(f.swatch, 'swatch')
  const pieces = list(f.pieces, 'pieces').map((p): PieceForm => ({
    id: text(p, 'id'),
    name: typed(p, 'name'),
    kind: oneOf(p, 'kind', KINDS),
    width: typed(p, 'width'),
    top: typed(p, 'top'),
    height: typed(p, 'height'),
    quantity: typed(p, 'quantity'),
    pattern: oneOf(p, 'pattern', PATTERNS),
    factor: typed(p, 'factor'),
  }))
  check(pieces.length <= MAX_PIECES, 'number of pieces')
  check(new Set(pieces.map((p) => p.id)).size === pieces.length, 'duplicate piece id')
  return {
    yarn: { grams: typed(yarn, 'grams'), meters: typed(yarn, 'meters') },
    gauge: { stitches: typed(gauge, 'stitches'), rows: typed(gauge, 'rows') },
    ribGauge: { stitches: typed(ribGauge, 'stitches'), rows: typed(ribGauge, 'rows') },
    swatch: {
      width: typed(swatch, 'width'),
      height: typed(swatch, 'height'),
      grams: typed(swatch, 'grams'),
      pattern: oneOf(swatch, 'pattern', PATTERNS),
    },
    margin: typed(f, 'margin'),
    pieces,
  }
}

function parseCountLines(v: unknown): CountLine[] {
  const lines = list(v, 'lines').map((l): CountLine => {
    const { name, color } = l
    check(typeof name === 'string' && name.length <= 100, 'line name')
    check(color === undefined || isColour(color), 'line color')
    const thread = parseThreadField(l.thread)
    return { name, ...(color !== undefined && { color }), ...(thread && { thread }), count: integer(l, 'count', 0, MAX_CROSSES) }
  })
  check(lines.length <= MAX_PALETTE, 'number of lines')
  return lines
}

function parseCalculation(c: Json, projectId: string): SavedCalculation {
  check(c.projectId === projectId, 'calculation project')
  const name = text(c, 'name')
  check(name.length <= MAX_CALCULATION_NAME, 'calculation name')
  const inputs = object(c.inputs, 'inputs')
  const base = {
    id: text(c, 'id'),
    projectId,
    name,
    order: integer(c, 'order', 0),
    // Newer formulas than the ones of this app are fine: the result is calculated here anyway.
    formulaVersion: integer(c, 'formulaVersion', 1),
    updatedAt: integer(c, 'updatedAt', 0),
  }
  if (c.kind === undefined) return { ...base, inputs: parseInputs(inputs) }
  const form = Object.fromEntries(CROSS_STITCH_FIELDS.map((field) => [field, typed(inputs, field)])) as unknown as CrossStitchForm
  // The chart does not have to be in the file: it may have been deleted.
  return { ...base, kind: oneOf(c, 'kind', ['cross-stitch']), chartId: text(c, 'chartId'), inputs: form, lines: parseCountLines(c.lines) }
}

/** The calculation may have been deleted by an app that does not know counters. Then the counter goes on without it. */
function parseSource(v: unknown, calculations: SavedCalculation[]): CounterSource | undefined {
  if (v === undefined) return undefined
  const o = object(v, 'source')
  const source: CounterSource = {
    calculationId: text(o, 'calculationId'),
    pieceId: text(o, 'pieceId'),
    copy: integer(o, 'copy', 1, 99),
    rows: integer(o, 'rows', 1, MAX_GRID),
    ...(o.stitches !== undefined && { stitches: integer(o, 'stitches', 1, MAX_GRID) }),
  }
  return calculations.some((c) => !c.kind && c.id === source.calculationId) ? source : undefined
}

function parseCounter(c: Json, projectId: string, calculations: SavedCalculation[]): Counter {
  check(c.projectId === projectId, 'counter project')
  const name = text(c, 'name')
  check(name.length <= MAX_COUNTER_NAME, 'counter name')
  const marks = parseMarks(c.marks)
  const source = parseSource(c.source, calculations)
  return {
    id: text(c, 'id'),
    projectId,
    name,
    order: integer(c, 'order', 0),
    ...(c.rows !== undefined && { rows: integer(c, 'rows', 1, MAX_GRID) }),
    ...(c.stitches !== undefined && { stitches: integer(c, 'stitches', 1, MAX_GRID) }),
    ...(c.firstRowSide !== undefined && { firstRowSide: oneOf(c, 'firstRowSide', ['right', 'wrong']) }),
    ...(marks.length > 0 && { marks }),
    ...(source && { source }),
  }
}

/** Rows are counted one after another, and may go beyond the last one if the counter was made shorter. */
function parseCounterProgress(p: Json, counter: Counter): Progress {
  const rows = p.completedRows
  check(Array.isArray(rows) && rows.length <= MAX_GRID && rows.every((r, i) => r === i + 1), 'completedRows')
  const progress: Progress = {
    chartId: counter.id,
    kind: oneOf(p, 'kind', ['rows']),
    completedRows: rows as number[],
    currentRow: integer(p, 'currentRow', Math.max(1, rows.length), Math.min(rows.length + 1, MAX_GRID)),
    stitchesDone: integer(p, 'stitchesDone', 0, counterGrid(counter).stitches),
  }
  check(fitCounter(progress, counter) === progress, 'progress of a counter')
  return progress
}

function parseProgress(p: Json, charts: Chart[], counters: Counter[]): Progress {
  const counter = counters.find((c) => c.id === p.chartId)
  if (counter) return parseCounterProgress(p, counter)
  const chart = charts.find((c) => c.id === p.chartId)
  check(chart !== undefined, 'progress chart')
  const rows = p.completedRows
  check(Array.isArray(rows), 'completedRows')
  check(
    rows.every((r, i) => Number.isInteger(r) && r >= 1 && r <= chart.rows && (i === 0 || r > rows[i - 1])),
    'completedRows',
  )
  return {
    chartId: chart.id,
    kind: oneOf(p, 'kind', ['rows']),
    completedRows: rows as number[],
    currentRow: integer(p, 'currentRow', 1, chart.rows),
    stitchesDone: integer(p, 'stitchesDone', 0, chart.stitches),
  }
}

export async function parseProject(json: string): Promise<{ bundle: ProjectBundle; exportedAt: number }> {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    throw new TransferError('invalid', 'JSON')
  }
  const file = object(raw, 'file')
  check(file.format === FORMAT, 'format')
  const version = integer(file, 'schemaVersion', 1)
  if (version > SCHEMA_VERSION) throw new TransferError('newer')

  const p = object(file.project, 'project')
  const project: Project = {
    id: text(p, 'id'),
    name: text(p, 'name'),
    craft: oneOf(p, 'craft', ['knitting', 'embroidery']),
    createdAt: integer(p, 'createdAt', 0),
    updatedAt: integer(p, 'updatedAt', 0),
  }

  const images = list(file.images, 'images').map((i): ChartImage => {
    const mimeType = oneOf(i, 'mimeType', IMAGE_TYPES)
    check(i.projectId === project.id, 'image project')
    return {
      id: text(i, 'id'),
      projectId: project.id,
      blob: parseImageData(text(i, 'data'), mimeType),
      mimeType,
      width: integer(i, 'width', 1),
      height: integer(i, 'height', 1),
    }
  })

  const charts = list(file.charts, 'charts').map((c): Chart => {
    check(c.projectId === project.id, 'chart project')
    const source = version === 1 ? 'image' : oneOf(c, 'source', ['image', 'cells'])
    const maxSide = source === 'image' ? MAX_GRID : MAX_CELLS_SIDE
    const marks = parseMarks(c.marks)
    const base = {
      id: text(c, 'id'),
      projectId: project.id,
      name: text(c, 'name'),
      order: integer(c, 'order', 0),
      rows: integer(c, 'rows', 1, maxSide),
      stitches: integer(c, 'stitches', 1, maxSide),
      firstRowEdge: oneOf(c, 'firstRowEdge', ['bottom', 'top']),
      stitchNumberingSide: oneOf(c, 'stitchNumberingSide', ['right', 'left']),
      firstRowDirection: oneOf(c, 'firstRowDirection', ['rtl', 'ltr']),
      alternating: flag(c, 'alternating'),
      rowOffset: integer(c, 'rowOffset', Number.MIN_SAFE_INTEGER),
      stitchOffset: integer(c, 'stitchOffset', Number.MIN_SAFE_INTEGER),
      ...(marks.length > 0 && { marks }),
    }
    if (source === 'image') {
      check(images.some((i) => i.id === c.imageId), 'chart image')
      const threads = parseThreadLines(c.threads)
      return { ...base, source, imageId: text(c, 'imageId'), crop: parseCrop(c.crop), ...(threads.length > 0 && { threads }) }
    }
    check(base.rows * base.stitches <= MAX_CELLS, 'grid size')
    const { cellRatio } = c
    check(typeof cellRatio === 'number' && cellRatio >= MIN_RATIO && cellRatio <= MAX_RATIO, 'cellRatio')
    return { ...base, source, cellRatio, cellsRevision: text(c, 'cellsRevision') }
  })

  const cells = version === 1 ? [] : await Promise.all(list(file.cells, 'cells').map((c) => parseCells(c, charts)))
  const calculations = version < 3 ? [] : list(file.calculations, 'calculations').map((c) => parseCalculation(c, project.id))
  const counters = version < 6 && file.counters === undefined ? [] : list(file.counters, 'counters').map((c) => parseCounter(c, project.id, calculations))
  const progress = list(file.progress, 'progress').map((item) => parseProgress(item, charts, counters))
  const groups = [[...charts, ...counters].map((c) => c.id), images.map((i) => i.id), progress.map((x) => x.chartId), cells.map((x) => x.chartId), calculations.map((x) => x.id)]
  for (const ids of groups)
    check(new Set(ids).size === ids.length, 'duplicate id')
  check(progress.length === charts.length + counters.length, 'progress')
  check(cells.length === charts.filter((c) => c.source === 'cells').length, 'cells')

  return { bundle: { project, charts, images, progress, cells, calculations, counters }, exportedAt: integer(file, 'exportedAt', 0) }
}
