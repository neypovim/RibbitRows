import type { Chart, Thumbnail } from '../domain/types'
import { renderCellsThumbnail, renderThumbnail } from '../platform/thumbnail'
import { db } from './db'

/** Changes whenever the thumbnail of a chart has to be made again. */
export function sourceKey(chart: Chart): string {
  return chart.source === 'image'
    ? `${chart.imageId} ${chart.crop.map(({ x, y }) => `${x},${y}`).join(' ')}`
    : `${chart.cellsRevision} ${chart.cellRatio}`
}

export const isCurrent = (thumbnail: Thumbnail, chart: Chart): boolean => thumbnail.sourceKey === sourceKey(chart)

async function render(chart: Chart) {
  if (chart.source === 'image') {
    const image = await db.images.get(chart.imageId)
    return image && renderThumbnail(image.blob, chart.crop)
  }
  const cells = await db.cells.get(chart.id)
  return cells && renderCellsThumbnail(chart, cells)
}

async function build(chartId: string): Promise<void> {
  const chart = await db.charts.get(chartId)
  if (!chart) return
  const existing = await db.thumbnails.get(chartId)
  if (existing && isCurrent(existing, chart)) return
  const picture = await render(chart)
  if (!picture) return
  await db.transaction('rw', db.charts, db.thumbnails, async () => {
    const thumbnail = { chartId, sourceKey: sourceKey(chart), ...picture }
    // The chart may have been changed or deleted in the meantime.
    const latest = await db.charts.get(chartId)
    if (latest && isCurrent(thumbnail, latest)) await db.thumbnails.put(thumbnail)
  })
}

let queue = Promise.resolve()

/**
 * Makes the thumbnail of a chart if it is missing or out of date. One at a time, because each
 * needs the full image in memory. Never fails: a thumbnail is optional, and can be made later.
 */
export function ensureThumbnail(chartId: string): Promise<void> {
  queue = queue.then(() => build(chartId)).catch(() => {})
  return queue
}

export async function ensureProjectThumbnails(projectId: string): Promise<void> {
  const chartIds = await db.charts.where('projectId').equals(projectId).primaryKeys()
  await Promise.all(chartIds.map(ensureThumbnail))
}
