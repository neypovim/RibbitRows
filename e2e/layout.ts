import { expect, type Page } from '@playwright/test'

/** Everything that can be tapped is at least 44 px in both directions, and nothing sticks out sideways. */
export async function checkLayout(page: Page) {
  const problems = await page.evaluate(() => {
    const small = [...document.querySelectorAll<HTMLElement>('button, a, select, summary, input:not([hidden])')]
      // The link of a card covers the whole card.
      .filter((e) => !e.closest('.project-card'))
      // These are tapped by their label.
      .map((e) => (e.matches('[type=checkbox], [type=color]') ? (e.closest('label') ?? e) : e))
      // Not shown at this window size, or in a closed part of the page.
      .filter((e) => e.checkVisibility())
      .map((e) => ({ name: e.getAttribute('aria-label') ?? e.textContent, box: e.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
      .map(({ name, box }) => `${name}: ${box.width} x ${box.height}`)
    const wide = document.documentElement.scrollWidth - innerWidth
    // Text that does not fit its button.
    for (const e of document.querySelectorAll<HTMLElement>('button, a.button'))
      if (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) small.push(`${e.textContent} does not fit`)
    return wide > 0 ? [...small, `page is ${wide} px too wide`] : small
  })
  expect(problems).toEqual([])
}

/** Resizes the window, and waits until the app has drawn itself for the new size: the panel may move. */
export async function resize(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  // Nothing is open yet, so nothing has to be drawn.
  if (page.url() === 'about:blank') return
  await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

/** Where the outline of the current row is on the chart: only it and the number of the row have this color. */
export const currentRow = (page: Page) =>
  page.locator('.zoom-canvas').evaluate((e: HTMLCanvasElement) => {
    const { data } = e.getContext('2d')!.getImageData(0, 0, e.width, e.height)
    let top = -1
    let bottom = -1
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 255 || data[i + 1] !== 138 || data[i + 2] !== 92) continue
      bottom = Math.floor(i / 4 / e.width)
      if (top < 0) top = bottom
    }
    const ratio = e.width / e.clientWidth
    return { top: top / ratio, bottom: (bottom + 1) / ratio }
  })
