import type { NewImage } from '../db/repository'

export type ImageKind = 'chart' | 'photo'

const MAX_SIDE = 4096
/** Keeps a project of about five photos under 20 MB once encoded as base64. */
const PHOTO_BYTES = 3_000_000
const STORABLE = ['image/png', 'image/jpeg', 'image/webp']

export function guessKind(file: File): ImageKind {
  return /image\/(jpeg|heic|heif)/.test(file.type) ? 'photo' : 'chart'
}

async function encode(bitmap: ImageBitmap, scale: number, type: string, quality?: number): Promise<NewImage> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  if (type !== 'image/png') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
  if (!blob) throw new Error('Image encoding failed')
  return { blob, mimeType: blob.type, width: canvas.width, height: canvas.height }
}

async function encodePhoto(bitmap: ImageBitmap, scale: number): Promise<NewImage> {
  for (let s = scale; ; s *= 0.8) {
    for (const quality of [0.92, 0.85]) {
      let image = await encode(bitmap, s, 'image/webp', quality)
      // Browsers that cannot write WebP silently return a PNG.
      if (image.mimeType !== 'image/webp') image = await encode(bitmap, s, 'image/jpeg', quality)
      if (image.blob.size <= PHOTO_BYTES) return image
    }
  }
}

/**
 * Digital charts stay lossless: the original file if it is small enough, otherwise a smaller PNG.
 * Photos may be re-encoded with high-quality lossy compression.
 */
export async function prepareImage(file: File, kind: ImageKind): Promise<NewImage> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const keep = scale === 1 && STORABLE.includes(file.type) && (kind === 'chart' || file.size <= PHOTO_BYTES)
    if (keep) {
      // Copied into memory, so saving does not depend on the original file staying in place.
      const blob = new Blob([await file.arrayBuffer()], { type: file.type })
      return { blob, mimeType: file.type, width: bitmap.width, height: bitmap.height }
    }
    return kind === 'chart' ? await encode(bitmap, scale, 'image/png') : await encodePhoto(bitmap, scale)
  } finally {
    bitmap.close()
  }
}
