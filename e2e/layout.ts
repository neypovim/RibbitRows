import { expect, type Page } from '@playwright/test'

/** Everything that can be tapped is at least 44 px in both directions, and nothing sticks out sideways. */
export async function checkLayout(page: Page) {
  const problems = await page.evaluate(() => {
    const small = [...document.querySelectorAll<HTMLElement>('button, a, select, input:not([hidden])')]
      // The link of a card covers the whole card.
      .filter((e) => !e.closest('.project-card'))
      // These are tapped by their label.
      .map((e) => (e.matches('[type=checkbox], [type=color]') ? (e.closest('label') ?? e) : e))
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
