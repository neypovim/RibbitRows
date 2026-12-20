import { expect, test, type Page } from '@playwright/test'
import { checkLayout, resize } from './layout'
import { seed, seedFrog } from './seed'

const LANGUAGES = {
  en: { open: 'Open', edit: 'Edit cells', grid: 'Grid settings', threads: 'Threads', calculate: 'Calculate thread', delete: 'Delete' },
  uk: { open: 'Відкрити', edit: 'Редагувати клітинки', grid: 'Налаштування сітки', threads: 'Нитки', calculate: 'Розрахувати нитки', delete: 'Видалити' },
} as const
type Action = keyof (typeof LANGUAGES)['en']

/** What is between the first and the last button. */
const CARDS: { name: string; project: string; craft?: 'knitting' | 'embroidery'; actions: Action[] }[] = [
  { name: 'embroidery with cells', project: 'p', craft: 'embroidery', actions: ['edit', 'grid', 'calculate'] },
  { name: 'knitting with cells', project: 'p', craft: 'knitting', actions: ['edit', 'grid'] },
  { name: 'an embroidery picture', project: 'b', actions: ['grid', 'threads', 'calculate'] },
  { name: 'a knitting picture', project: 'a', actions: ['grid'] },
]

const card = (page: Page) => page.locator('article.card').first()
const boxes = (page: Page) =>
  card(page).locator('.button, button').evaluateAll((all) =>
    all.map((e) => {
      const { x, y, width, height } = e.getBoundingClientRect()
      return { text: e.textContent, x, y, width, height }
    }))

for (const language of ['en', 'uk'] as const)
  for (const { name, project, craft, actions } of CARDS)
    test(`the card of ${name} is tidy in ${language}`, async ({ page }, info) => {
      const text = LANGUAGES[language]
      if (craft) await seedFrog(page, craft)
      else await seed(page)
      await page.getByLabel(/^(Language|Мова)$/).selectOption(language)
      await page.goto(`#/project/${project}`)
      await expect(card(page)).toBeVisible()
      for (const width of [320, 360, 412]) {
        await resize(page, width, 700)
        await checkLayout(page)
        const all = await boxes(page)
        expect(all.map((b) => b.text)).toEqual([text.open, ...actions.map((a) => text[a]), text.delete])
        const open = all[0]!
        const remove = all.at(-1)!
        const middle = all.slice(1, -1)
        middle.forEach((b, i) => {
          const alone = i === middle.length - 1 && i % 2 === 0
          expect(b.width, `${b.text} at ${width}`).toBeCloseTo(alone ? open.width : (open.width - 10) / 2, 0)
          if (i % 2 === 1) expect(b.y).toBe(middle[i - 1]!.y)
          expect(remove.y - b.y - b.height).toBeGreaterThanOrEqual(14)
        })
        expect(remove.x + remove.width).toBeCloseTo(open.x + open.width, 0)
        await card(page).screenshot({ path: info.outputPath(`card-${width}.png`) })
      }

      const remove = card(page).getByRole('button', { name: text.delete })
      let asked = 0
      page.once('dialog', (d) => {
        asked++
        void d.dismiss()
      })
      await remove.tap()
      expect(asked).toBe(1)
      await expect(card(page)).toBeVisible()
    })

test('the buttons of a card get one column with enlarged text', async ({ page }, info) => {
  await seedFrog(page, 'embroidery')
  await page.getByLabel('Language').selectOption('uk')
  await page.goto('#/project/p')
  await resize(page, 320, 700)
  await page.evaluate(() => (document.documentElement.style.fontSize = '150%'))
  const all = await boxes(page)
  for (const b of all.slice(0, -1)) expect(b.width).toBeCloseTo(all[0]!.width, 0)
  expect(await card(page).evaluate((e) => [...e.querySelectorAll('.button, button')].filter((b) => b.scrollWidth > b.clientWidth + 1).length)).toBe(0)
  await card(page).screenshot({ path: info.outputPath('card-large-text.png') })
})
