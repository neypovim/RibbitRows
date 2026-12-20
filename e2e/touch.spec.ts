import { expect, test, type Page } from '@playwright/test'
import { seed, seedFrog } from './seed'

const TAPPABLE = 'button:not(:disabled), a, summary, .segments label, label.button:not([aria-disabled=true])'

/** Forces a state on everything that can be tapped, one by one, and returns what looks the same as before. */
async function unchanged(page: Page, states: string[]) {
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' })
  const client = await page.context().newCDPSession(page)
  await client.send('DOM.enable')
  await client.send('CSS.enable')
  const { root } = await client.send('DOM.getDocument')
  const { nodeIds } = await client.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: TAPPABLE })
  const look = (index: number) =>
    page.evaluate(([selector, i]) => {
      const element = document.querySelectorAll<HTMLElement>(selector)[i]!
      if (!element.checkVisibility()) return null
      const card = element.closest('.project-card')
      const styles = [getComputedStyle(element), getComputedStyle(element, '::after'), ...(card ? [getComputedStyle(card)] : [])]
      return {
        name: `${element.tagName} ${element.className} ${element.getAttribute('aria-label') ?? element.textContent}`,
        highlight: styles[0]!.getPropertyValue('-webkit-tap-highlight-color'),
        look: styles.map((s) => [s.transform, s.boxShadow, s.backgroundColor, s.filter, s.opacity, s.outlineStyle, s.outlineWidth].join()).join('|'),
      }
    }, [TAPPABLE, index] as const)
  const same: string[] = []
  let checked = 0
  for (const [i, nodeId] of nodeIds.entries()) {
    const before = await look(i)
    if (!before) continue
    checked++
    expect(before.highlight, before.name).toBe('rgba(0, 0, 0, 0)')
    await client.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: states })
    const after = await look(i)
    await client.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
    if (after!.look === before.look) same.push(before.name)
  }
  await client.detach()
  expect(checked).toBeGreaterThan(0)
  return same
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`shows what is pressed or focused without the highlight of the browser, motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    const check = async (where: string) => {
      expect(await unchanged(page, ['active']), `${where}, pressed`).toEqual([])
      // The choices of a segment have their focus on the hidden input, and so has the color button.
      const focus = await unchanged(page, ['focus', 'focus-visible'])
      expect(focus.filter((name) => !name.startsWith('LABEL')), `${where}, focused`).toEqual([])
    }
    await seed(page)
    await check('projects')
    await page.goto('#/chart/ca')
    await expect(page.locator('.controls .add')).toBeVisible()
    await check('tracker')
    await page.goto('#/calculators/yarn')
    await page.getByRole('button', { name: 'Шарф' }).click()
    await expect(page.locator('.piece')).toHaveCount(1)
    await check('calculator')
  })
}

test('shows what is pressed or focused in the cell editor and a project', async ({ page }) => {
  await seedFrog(page)
  for (const [address, ready] of [['#/project/p', 'Edit cells'], ['#/chart/c/cells', 'Done']] as const) {
    await page.goto(address)
    await expect(page.getByRole('link', { name: ready })).toBeVisible()
    expect(await unchanged(page, ['active']), `${address}, pressed`).toEqual([])
    const focus = await unchanged(page, ['focus', 'focus-visible'])
    expect(focus.filter((name) => !name.startsWith('LABEL')), `${address}, focused`).toEqual([])
  }
})
