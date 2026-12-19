import type { Chart, Thumbnail } from '../domain/types'
import { renderThumbnail } from '../platform/thumbnail'
import { db } from './db'

/** Was it made from the image and the grid area that the chart has now? */
export function isCurrent(thumbnail: Thumbnail, chart: Chart): boolean {
  return (
    thumbnail.imageId === chart.imageId &&
    thumbnail.crop.every((p, i) => p.x === chart.crop[i]!.x && p.y === chart.crop[i]!.y)
  )
}

async function build(chartId: string): Promise<void> {
  const chart = await db.charts.get(chartId)
  if (!chart) return
  const existing = await db.thumbnails.get(chartId)
  if (existing && isCurrent(existing, chart)) return
  const image = await db.images.get(chart.imageId)
  if (!image) return

  const picture = await renderThumbnail(image.blob, chart.crop)
  await db.transaction('rw', db.charts, db.thumbnails, async () => {
    const thumbnail = { chartId, imageId: chart.imageId, crop: chart.crop, ...picture }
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
