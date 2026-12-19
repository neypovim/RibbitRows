import { crc32, deflateSync } from 'node:zlib'

/** A generated chart, so that no real pattern has to be stored in the repository. */
export const CHART = { width: 2176, height: 2284, stitches: 72, rows: 106, left: 80, top: 120, cellWidth: 28, cellHeight: 20 }

/** The edges of the grid as fractions of the image size. */
export const GRID = {
  left: CHART.left / CHART.width,
  top: CHART.top / CHART.height,
  right: (CHART.left + CHART.stitches * CHART.cellWidth) / CHART.width,
  bottom: (CHART.top + CHART.rows * CHART.cellHeight) / CHART.height,
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

function pixel(x: number, y: number, colours: [number, number]): number {
  const gx = x - CHART.left
  const gy = y - CHART.top
  const column = Math.floor(gx / CHART.cellWidth)
  const line = Math.floor(gy / CHART.cellHeight)
  if (gx < 0 || gy < 0 || column >= CHART.stitches || line >= CHART.rows) return 0xffffff
  if (gx % CHART.cellWidth === 0 || gy % CHART.cellHeight === 0) {
    const ten =
      (gx % CHART.cellWidth === 0 && (CHART.stitches - column) % 10 === 0) ||
      (gy % CHART.cellHeight === 0 && (CHART.rows - line) % 10 === 0)
    return ten ? 0xd02020 : 0x909090
  }
  return (column + line) % 12 < 5 ? colours[0] : colours[1]
}

/** Encodes a picture given by a color like 0x9bd36a for every pixel. */
export function encodePng(width: number, height: number, colour: (x: number, y: number) => number): Buffer<ArrayBuffer> {
  const stride = width * 3 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) raw.writeUIntBE(colour(x, y), y * stride + 1 + x * 3, 3)
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** A PNG with 1.4:1 cells, a margin, and stronger lines every ten stitches and rows. */
export const generateChart = (colours: [number, number] = [0x3c8d5a, 0x202020]): Buffer<ArrayBuffer> =>
  encodePng(CHART.width, CHART.height, (x, y) => pixel(x, y, colours))
