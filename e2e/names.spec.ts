import { expect, test } from '@playwright/test'
import { checkLayout, resize } from './layout'
import { seed } from './seed'

const NAMES = {
  uk: { charts: 'Схеми узорів', add: 'Додати схему узору', calculator: 'Розрахунок пряжі та деталей', yarn: 'Пряжа та деталі' },
  en: { charts: 'Pattern charts', add: 'Add pattern chart', calculator: 'Yarn and parts calculator', yarn: 'Yarn and parts' },
}

for (const language of ['uk', 'en'] as const)
  test(`fits the names of the charts and the calculator in ${language}`, async ({ page }, info) => {
    await seed(page)
    await page.getByLabel('Мова').selectOption(language)
    const names = NAMES[language]
    for (const width of [320, 360, 412]) {
      await resize(page, width, 640)
      const check = async (place: string) => {
        await checkLayout(page)
        // No word is broken or cut.
        const cut = await page.locator('h1, h2, .card > a, a.button').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent))
        expect(cut, `${place} at ${width}`).toEqual([])
        await page.screenshot({ path: info.outputPath(`${place}-${width}.png`) })
      }
      await page.goto('#/project/a')
      await expect(page.getByRole('heading', { name: names.charts, exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: names.yarn, exact: true })).toBeVisible()
      await expect(page.getByRole('link', { name: names.add, exact: true })).toBeVisible()
      await check('project')
      await page.goto('#/calculators')
      await page.getByRole('link', { name: names.calculator, exact: true }).tap()
      await expect(page.getByRole('heading', { name: names.calculator, exact: true, level: 1 })).toBeVisible()
      await check('calculator')
    }
  })
