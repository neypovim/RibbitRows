import type { CSSProperties } from 'react'
import { hexToRgb } from '../../domain/cells/pixels'
import type { PaletteEntry } from '../../domain/types'

/** Black or white, whichever is easier to read on a color. */
function readableOn(color: string): string {
  const [r, g, b] = hexToRgb(color)
  return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#000000' : '#ffffff'
}

/** The color of a palette entry, with its symbol or number. 0 stands for empty cells. */
export function Swatch({ n, entry }: { n: number; entry?: PaletteEntry }) {
  const style = entry?.color ? ({ background: entry.color, color: readableOn(entry.color) } as CSSProperties) : undefined
  return <span className="swatch" style={style}>{n === 0 ? '·' : (entry?.symbol ?? n)}</span>
}
