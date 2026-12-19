import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync('src/ui/tokens.css', 'utf8')
const colour = (name: string) => {
  const hex = new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)?.[1]
  if (!hex) throw new Error(`No colour --${name}`)
  return hex
}
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

it.each([
  ['ink', 'ground'], ['ink', 'card'], ['ink', 'lime'], ['ink', 'yellow'], ['ink', 'coral'], ['ink', 'cream'],
  ['muted', 'ground'], ['muted', 'card'], ['danger', 'card'], ['hero', 'card'], ['hero', 'ground'],
  ['cream', 'hero'], ['hero-muted', 'hero'], ['cream', 'ink'],
  ['cream', 'night'], ['night-muted', 'night'], ['coral', 'night'], ['lime', 'night'],
])('%s text on %s has a contrast of at least 4.5:1', (text, background) => {
  const [a, b] = [luminance(colour(text)), luminance(colour(background))]
  expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5)
})
