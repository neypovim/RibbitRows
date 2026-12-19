import { cropRect, gridTransform } from '../domain/grid/mapping'
import { isRectangle } from '../domain/grid/quad'
import { warp } from '../domain/grid/warp'
import type { Quad } from '../domain/types'

const WIDTH = 480
/** Only a band in the middle is shown, so very tall charts do not need more. */
const MAX_HEIGHT = 1920

function context(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Image encoding failed'))), type, 0.9),
  )

/** A small picture of the grid area only. Tilted photos are straightened. */
export async function renderThumbnail(image: Blob, crop: Quad): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(image)
  try {
    const area = cropRect(crop, bitmap)
    const scale = Math.min(1, WIDTH / area.width, MAX_HEIGHT / area.height)
    const width = Math.max(1, Math.round(area.width * scale))
    const height = Math.max(1, Math.round(area.height * scale))
    const ctx = context(width, height)

    if (isRectangle(crop)) {
      ctx.drawImage(bitmap, area.x, area.y, area.width, area.height, 0, 0, width, height)
    } else {
      // Shrunk first, so that thin lines are averaged instead of skipped.
      const draft = Math.min(1, scale * 2)
      const w = Math.max(1, Math.round(area.width * draft))
      const h = Math.max(1, Math.round(area.height * draft))
      const source = context(w, h)
      source.drawImage(bitmap, area.x, area.y, area.width, area.height, 0, 0, w, h)
      const grid = gridTransform(crop, bitmap)
      const straight = warp(source.getImageData(0, 0, w, h), width, height, (u, v) => {
        const p = grid.toImage(u, v)
        return { x: ((p.x - area.x) * w) / area.width, y: ((p.y - area.y) * h) / area.height }
      })
      ctx.putImageData(new ImageData(straight.data, width, height), 0, 0)
    }

    if (image.type === 'image/png') return { blob: await toBlob(ctx.canvas, 'image/png'), width, height }
    const blob = await toBlob(ctx.canvas, 'image/webp')
    // Browsers that cannot write WebP silently return a PNG.
    return { blob: blob.type === 'image/webp' ? blob : await toBlob(ctx.canvas, 'image/jpeg'), width, height }
  } finally {
    bitmap.close()
  }
}
