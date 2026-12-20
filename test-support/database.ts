import Dexie from 'dexie'
import saved from './database-v4.json'

type Plain = Record<string, unknown>

/** What the released version 0.4.0 stored, dumped from a browser. Files and bytes are written as base64. */
export const DATABASE_V4 = saved.tables as unknown as Record<string, Plain[]>

/** The schemas up to that version, as released. They must stay as they are. */
const SCHEMAS: Record<string, string>[] = [
  { projects: 'id, updatedAt', charts: 'id, projectId', images: 'id, projectId', progress: 'chartId', localState: 'projectId' },
  { thumbnails: 'chartId' },
  { cells: 'chartId, projectId' },
  { calculations: 'id, projectId' },
]

const bytes = (base64: unknown) => Uint8Array.from(Buffer.from(base64 as string, 'base64'))

function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive)
  if (typeof value !== 'object' || value === null) return value
  const o = value as Plain
  if ('__blob' in o) return new Blob([bytes(o.__blob)], { type: o.type as string })
  if ('__bytes' in o) return bytes(o.__bytes)
  return Object.fromEntries(Object.entries(o).map(([key, v]) => [key, revive(v)]))
}

/** The other way around, so that all of a database can be compared. */
export async function plain(value: unknown): Promise<unknown> {
  if (value instanceof Blob) return { __blob: Buffer.from(await value.arrayBuffer()).toString('base64'), type: value.type }
  if (value instanceof Uint8Array) return { __bytes: Buffer.from(value).toString('base64') }
  if (Array.isArray(value)) return Promise.all(value.map(plain))
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, v]) => [key, await plain(v)])))
}

/** Makes the database as version 0.4.0 left it. */
export async function createDatabaseV4(): Promise<void> {
  const old = new Dexie('ribbit-rows')
  SCHEMAS.forEach((schema, i) => old.version(i + 1).stores(schema))
  for (const [table, rows] of Object.entries(DATABASE_V4)) await old.table(table).bulkAdd(rows.map(revive))
  old.close()
}
