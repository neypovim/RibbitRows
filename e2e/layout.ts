import { expect, type Page } from '@playwright/test'

/** Everything that can be tapped is at least 44 px in both directions, and nothing sticks out sideways. */
export async function checkLayout(page: Page) {
  const problems = await page.evaluate(() => {
    const small = [...document.querySelectorAll<HTMLElement>('button, a, select, input:not([hidden])')]
      // The link of a card covers the whole card.
      .filter((e) => !e.closest('.project-card'))
      // A checkbox is tapped by its label.
      .map((e) => (e.matches('[type=checkbox]') ? (e.closest('label') ?? e) : e))
      .map((e) => ({ name: e.getAttribute('aria-label') ?? e.textContent, box: e.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
      .map(({ name, box }) => `${name}: ${box.width} x ${box.height}`)
    const wide = document.documentElement.scrollWidth - innerWidth
    return wide > 0 ? [...small, `page is ${wide} px too wide`] : small
  })
  expect(problems).toEqual([])
}
