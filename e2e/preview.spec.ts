import { expect, test, type Page } from '@playwright/test'
import { frogPng } from '../test-support/cells'
import { checkLayout, resize } from './layout'
import { seed } from './seed'

const WIDTHS = [320, 360, 412]
const LANGUAGES = {
  en: { fromPicture: 'Create chart from picture', picture: 'Picture', colours: 'Colors used: 6', background: 'Leave the background empty' },
  uk: { fromPicture: 'Створити схему з картинки', picture: 'Картинка', colours: 'Використано кольорів: 6', background: 'Залишити тло порожнім' },
} as const
type Language = keyof typeof LANGUAGES

const choose = (page: Page, language: Language) => page.getByLabel(/^(Language|Мова)$/).selectOption(language)

for (const language of ['en', 'uk'] as const)
  test(`the preview of a picture scrolls with the form in ${language}`, async ({ page }, info) => {
    const text = LANGUAGES[language]
    await resize(page, 360, 640)
    await page.goto('')
    await choose(page, language)
    await page.getByRole('link', { name: text.fromPicture }).tap()
    await page.getByLabel(text.picture, { exact: true }).setInputFiles({ name: 'Frog.png', mimeType: 'image/png', buffer: frogPng() })
    await expect(page.getByText(text.colours)).toBeVisible()
    const preview = page.locator('.crop-area')
    const background = page.getByLabel(text.background)
    for (const [width, height] of [...WIDTHS.map((w) => [w, w === 320 ? 568 : 700] as const), [1280, 800], [780, 340]] as const) {
      await resize(page, width, height)
      await page.evaluate(() => scrollTo(0, 0))
      await checkLayout(page)
      const before = (await preview.boundingBox())!
      if (width < 600) expect(before.height / height).toBeLessThanOrEqual(0.41)
      if (width < 600) await page.screenshot({ path: info.outputPath(`form-${width}.png`), fullPage: true })
      await page.evaluate(() => scrollTo(0, 200))
      expect((await preview.boundingBox())!.y).toBeCloseTo(before.y - 200, 0)
      // Nothing lies over the fields further down.
      await background.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      expect(await background.evaluate((e) => {
        const box = e.getBoundingClientRect()
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === e
      })).toBe(true)
    }
  })

test('the chart stays in view in the grid settings', async ({ page }) => {
  await resize(page, 360, 700)
  await seed(page)
  await page.goto('#/chart/cb/grid')
  await expect(page.locator('.crop-area')).toBeVisible()
  await page.evaluate(() => scrollTo(0, 400))
  expect((await page.locator('.crop-area').boundingBox())!.y).toBeCloseTo(8, 0)
})
