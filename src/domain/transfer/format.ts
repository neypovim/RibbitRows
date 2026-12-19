import { isValidQuad } from '../grid/quad'
import type { ChartImage, ImageChart, Point, Progress, Project, Quad } from '../types'
import type { Chart } from '../types'
import { MAX_GRID } from '../types'

export const SCHEMA_VERSION = 1
const FORMAT = 'ribbit-rows-project'
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

export interface ProjectBundle {
  project: Project
  charts: Chart[]
  images: ChartImage[]
  progress: Progress[]
}

export class TransferError extends Error {
  constructor(readonly code: 'invalid' | 'newer' | 'exists' | 'changed', detail = '') {
    super(`${code} ${detail}`.trim())
  }
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function fromBase64(data: string, type: string): Blob {
  let binary: string
  try {
    binary = atob(data)
  } catch {
    throw new TransferError('invalid', 'image data')
  }
  return new Blob([Uint8Array.from(binary, (c) => c.charCodeAt(0))], { type })
}

export async function serializeProject(bundle: ProjectBundle, exportedAt: number): Promise<Blob> {
  const images = await Promise.all(
    bundle.images.map(async ({ blob, ...image }) => ({ ...image, data: await toBase64(blob) })),
  )
  const file = { format: FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt, ...bundle, images }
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

export function parseProject(json: string): { bundle: ProjectBundle; exportedAt: number } {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    throw new TransferError('invalid', 'JSON')
  }
  const file = object(raw, 'file')
  check(file.format === FORMAT, 'format')
  if (integer(file, 'schemaVersion', 1) > SCHEMA_VERSION) throw new TransferError('newer')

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
      blob: fromBase64(text(i, 'data'), mimeType),
      mimeType,
      width: integer(i, 'width', 1),
      height: integer(i, 'height', 1),
    }
  })

  const charts = list(file.charts, 'charts').map((c): ImageChart => {
    check(c.projectId === project.id, 'chart project')
    check(images.some((i) => i.id === c.imageId), 'chart image')
    return {
      source: 'image',
      id: text(c, 'id'),
      projectId: project.id,
      name: text(c, 'name'),
      order: integer(c, 'order', 0),
      imageId: text(c, 'imageId'),
      crop: parseCrop(c.crop),
      rows: integer(c, 'rows', 1, MAX_GRID),
      stitches: integer(c, 'stitches', 1, MAX_GRID),
      firstRowEdge: oneOf(c, 'firstRowEdge', ['bottom', 'top']),
      stitchNumberingSide: oneOf(c, 'stitchNumberingSide', ['right', 'left']),
      firstRowDirection: oneOf(c, 'firstRowDirection', ['rtl', 'ltr']),
      alternating: flag(c, 'alternating'),
      rowOffset: integer(c, 'rowOffset', Number.MIN_SAFE_INTEGER),
      stitchOffset: integer(c, 'stitchOffset', Number.MIN_SAFE_INTEGER),
    }
  })

  const progress = list(file.progress, 'progress').map((item) => parseProgress(item, charts))
  for (const ids of [charts.map((c) => c.id), images.map((i) => i.id), progress.map((x) => x.chartId)])
    check(new Set(ids).size === ids.length, 'duplicate id')
  check(progress.length === charts.length, 'progress')

  return { bundle: { project, charts, images, progress }, exportedAt: integer(file, 'exportedAt', 0) }
}
