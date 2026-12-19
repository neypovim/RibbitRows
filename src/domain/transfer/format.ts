import { isValidQuad } from '../grid/quad'
import type { Chart, ChartCells, ChartImage, PaletteEntry, Point, Progress, Project, Quad } from '../types'
import { MAX_CELLS, MAX_CELLS_SIDE, MAX_GRID, MAX_PALETTE, MAX_RATIO, MIN_RATIO } from '../types'
import { fromBase64, pack, toBase64, unpack } from './bytes'

/** Version 1 only had charts with an image. Version 2 added `source` and `cells`. */
export const SCHEMA_VERSION = 2
const FORMAT = 'ribbit-rows-project'
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

export interface ProjectBundle {
  project: Project
  charts: Chart[]
  images: ChartImage[]
  progress: Progress[]
  cells: ChartCells[]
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
  const file = { format: FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt, ...bundle, images, cells }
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

function parseImageData(data: string, type: string): Blob {
  try {
    return new Blob([fromBase64(data)], { type })
  } catch {
    throw new TransferError('invalid', 'image data')
  }
}

function parsePalette(v: unknown): PaletteEntry[] {
  const palette = list(v, 'palette').map((e): PaletteEntry => {
    const { name, color, symbol } = e
    check(typeof name === 'string' && name.length <= 100, 'palette name')
    check(color === undefined || (typeof color === 'string' && /^#[0-9a-f]{6}$/.test(color)), 'color')
    check(symbol === undefined || (typeof symbol === 'string' && symbol !== '' && symbol.length <= 8), 'symbol')
    check(color !== undefined || symbol !== undefined, 'palette entry')
    return { id: text(e, 'id'), name, ...(color !== undefined && { color }), ...(symbol !== undefined && { symbol }) }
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

function parseProgress(p: Json, charts: Chart[]): Progress {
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
    }
    if (source === 'image') {
      check(images.some((i) => i.id === c.imageId), 'chart image')
      return { ...base, source, imageId: text(c, 'imageId'), crop: parseCrop(c.crop) }
    }
    check(base.rows * base.stitches <= MAX_CELLS, 'grid size')
    const { cellRatio } = c
    check(typeof cellRatio === 'number' && cellRatio >= MIN_RATIO && cellRatio <= MAX_RATIO, 'cellRatio')
    return { ...base, source, cellRatio, cellsRevision: text(c, 'cellsRevision') }
  })

  const cells = version === 1 ? [] : await Promise.all(list(file.cells, 'cells').map((c) => parseCells(c, charts)))
  const progress = list(file.progress, 'progress').map((item) => parseProgress(item, charts))
  for (const ids of [charts.map((c) => c.id), images.map((i) => i.id), progress.map((x) => x.chartId), cells.map((x) => x.chartId)])
    check(new Set(ids).size === ids.length, 'duplicate id')
  check(progress.length === charts.length, 'progress')
  check(cells.length === charts.filter((c) => c.source === 'cells').length, 'cells')

  return { bundle: { project, charts, images, progress, cells }, exportedAt: integer(file, 'exportedAt', 0) }
}
