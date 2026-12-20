import { expect, test } from '@playwright/test'
import pkg from '../package.json' with { type: 'json' }
import { checkLayout, resize } from './layout'
import { seed } from './seed'

test('shows the version at the bottom of the projects page', async ({ page }, info) => {
  await resize(page, 360, 640)
  const line = page.getByText(`Ribbit Rows ${pkg.version}`, { exact: true })
  const check = async () => {
    await line.scrollIntoViewIfNeeded()
    await expect(line).toBeInViewport({ ratio: 1 })
    await checkLayout(page)
    const problems = await line.evaluate((e) => {
      const box = e.getBoundingClientRect()
      const found = [...document.querySelectorAll('main *')]
        .filter((other) => other.checkVisibility() && !other.contains(e))
        .filter((other) => {
          const o = other.getBoundingClientRect()
          return o.left < box.right && o.right > box.left && o.bottom > box.top
        })
        .map((other) => `${other.tagName} ${other.className} overlaps or is below`)
      return e.closest('a, button, label, [role], [tabindex]') ? [...found, 'can be tapped'] : found
    })
    expect(problems).toEqual([])
  }

  await page.goto('')
  await check()
  await page.screenshot({ path: info.outputPath('empty.png') })
  await seed(page)
  await expect(page.locator('.project-card')).toHaveCount(3)
  await expect(page.locator('.storage')).toBeVisible()
  await check()
  await page.screenshot({ path: info.outputPath('projects.png') })
})
