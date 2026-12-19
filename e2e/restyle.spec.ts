import { expect, test } from '@playwright/test'
import { checkLayout } from './layout'
import { seed } from './seed'

test('projects page matches the mockup', async ({ page }, info) => {
  await seed(page)
  const card = (name: string) => page.locator('.project-card', { hasText: name })
  await expect(page.getByText('3 проєкти · все зберігається лише на цьому пристрої')).toBeVisible()
  await expect(card('Frog sweater').locator('.percent')).toHaveText('37%')
  await expect(card('Frog sweater')).toContainText('Ряд 41 з 106 · петля 12')
  await expect(card('Шапка з косами')).toContainText('стібок')
  await expect(card('Серветка')).toContainText('Усі ряди завершено!')
  await expect(card('Серветка').locator('.percent svg')).toBeVisible()
  await expect(card('Серветка').locator('.progress-frog')).toHaveCount(0)
  await expect(card('Frog sweater').locator('.progress-frog')).toBeVisible()

  // Completed rows are dimmed, but a finished project is shown in full colour.
  await expect(card('Frog sweater').locator('.chart-done')).toHaveCount(1)
  await expect(card('Серветка').locator('.chart-picture')).toBeVisible()
  await expect(card('Серветка').locator('.chart-done')).toHaveCount(0)

  for (const [width, height] of [[1280, 828], [390, 844], [320, 640]] as const) {
    await page.setViewportSize({ width, height })
    await checkLayout(page)
    // Nothing overlaps the hero band. The banner is slightly rotated, so its gap varies by a few pixels.
    const top = async (selector: string) => (await page.locator(selector).first().boundingBox())!.y
    const hero = (await page.locator('.hero').boundingBox())!
    const gap = (await top('.reminder')) - hero.y - hero.height
    expect(gap).toBeGreaterThanOrEqual(26)
    expect(gap).toBeLessThanOrEqual(34)
    expect(await top('.project-card')).toBeGreaterThan(await top('.reminder'))
    await expect(page.locator('.chart-picture')).toHaveCount(3)
    await page.screenshot({ path: info.outputPath(`projects-${width}.png`), fullPage: true })
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('link', { name: 'Frog sweater', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Frog sweater' })).toBeVisible()
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('project.png'), fullPage: true })
  await page.getByRole('link', { name: 'Назад' }).click()

  await page.getByRole('button', { name: 'Новий проєкт' }).click()
  await expect(page.getByLabel('Назва проєкту')).toBeFocused()
  await page.getByLabel('Назва проєкту').fill('Шарф')
  await page.getByText('Вишивка', { exact: true }).last().click()
  await expect(page.getByRole('radio', { name: 'Вишивка' })).toBeChecked()

  await expect(page.locator('.reminder')).toContainText('Frog sweater')
  await page.getByRole('button', { name: 'Нагадати за 3 дні' }).click()
  await expect(page.locator('.reminder')).toHaveCount(0)

  // All three fonts come with the app, the Cyrillic one included.
  const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replaceAll('"', '')))
  expect(new Set(fonts)).toEqual(new Set(['Bricolage Grotesque', 'DM Sans', 'Ubuntu Sans']))
})

test('tracker matches the mockup', async ({ page }, info) => {
  await seed(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('#/chart/ca')
  const row = page.locator('.counter.lime')
  const stitch = page.locator('.counter.cream')
  await expect(row).toContainText('41')
  await expect(stitch).toContainText('12')
  await expect(page.locator('.tracker-line')).toContainText('Справа наліво · лицьовий ряд')
  await expect(page.locator('.tracker-line')).toContainText('✓ 11 / 72')
  expect(await row.locator('.counter-value').evaluate((e) => getComputedStyle(e).fontSize)).toBe('80px')
  await page.evaluate(() => document.fonts.ready)

  const canvas = page.locator('.zoom-canvas')
  for (const [width, height] of [[390, 844], [360, 640], [844, 390], [1280, 828]] as const) {
    await page.setViewportSize({ width, height })
    await checkLayout(page)
    const chart = (await canvas.boundingBox())!
    expect(chart.height, `chart height at ${width} x ${height}`).toBeGreaterThan(170)
    // The controls stay on the screen, shadow included.
    const add = (await page.locator('.controls .finish').boundingBox())!
    expect(add.y + add.height + 4).toBeLessThanOrEqual(height)
    await page.getByRole('button', { name: 'Поточна петля' }).click()
    await page.screenshot({ path: info.outputPath(`tracker-${width}x${height}.png`) })
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // Numbers beside the chart are not cells.
  const box = (await canvas.boundingBox())!
  await canvas.tap({ position: { x: box.width - 10, y: box.height / 2 } })
  await canvas.tap({ position: { x: 100, y: 10 } })
  await expect(stitch).toContainText('12')

  // The zoom buttons are on the panel, not over the chart.
  await expect(page.locator('.tracker-canvas button')).toHaveCount(0)
  const zoom = (name: string) => page.locator('.panel').getByRole('button', { name })
  const picture = async () => (await canvas.screenshot()).toString('base64')
  const atStitch = await picture()
  await zoom('Збільшити').click()
  await expect.poll(picture).not.toBe(atStitch)
  await zoom('Зменшити').click()
  await expect.poll(picture).toBe(atStitch)
  await zoom('Уся схема').click()
  await expect.poll(picture).not.toBe(atStitch)
  await zoom('Поточна петля').click()
  await expect.poll(picture).toBe(atStitch)

  const add = page.getByRole('button', { name: '+1 петля' })
  await add.click()
  await expect(stitch).toContainText('13')
  await page.getByRole('button', { name: 'Закрити ряд' }).click()
  await expect(row).toContainText('42')
  await expect(page.locator('.tracker-line')).toContainText('Зліва направо · виворітний ряд')

  // Pressed buttons move down, unless the user prefers less motion.
  const pressed = async () => {
    await add.hover()
    await page.mouse.down()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const transform = await add.evaluate((e) => getComputedStyle(e).transform)
    await page.mouse.up()
    return transform
  }
  expect(await pressed()).toBe('matrix(1, 0, 0, 1, 0, 4)')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await pressed()).toBe('none')

  await page.goto('#/chart/cc')
  await expect(page.locator('.tracker-line')).toContainText('Усі ряди завершено!')
  await expect(page.locator('.progress-frog')).toHaveCount(0)
  await expect(add.or(page.getByRole('button', { name: '+1 стібок' }))).toBeDisabled()
  await page.screenshot({ path: info.outputPath('tracker-finished.png') })
})
