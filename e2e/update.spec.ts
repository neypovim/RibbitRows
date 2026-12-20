import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const SW = 'dist/sw.js'

test('asks before switching to a new version', async ({ page }) => {
  const original = readFileSync(SW, 'utf8')
  try {
    await page.goto('')
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible()
    await expect(page.getByText('A new version is available.')).toBeHidden()

    writeFileSync(SW, `${original}\n// new version`)
    await page.reload()
    await expect(page.getByText('A new version is available.')).toBeVisible()
    const waiting = () => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting))
    expect(await waiting()).toBe(true)

    await page.getByRole('button', { name: 'Update' }).click()
    await expect(page.getByText('A new version is available.')).toBeHidden()
    await expect.poll(() => waiting().catch(() => true)).toBe(false)
  } finally {
    writeFileSync(SW, original)
  }
})

test('updates from the page that asks for it, after a newer version has upgraded the database', async ({ page }) => {
  const original = readFileSync(SW, 'utf8')
  try {
    await page.goto('')
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible()
    await page.evaluate(() => new Promise<void>((resolve) => {
      const open = indexedDB.open('ribbit-rows', 990)
      open.onsuccess = () => {
        open.result.close()
        resolve()
      }
    }))
    await expect(page.getByRole('heading', { name: 'Update the app' })).toBeVisible()

    writeFileSync(SW, `${original}\n// newer version`)
    const reloaded = page.waitForEvent('load')
    await page.getByRole('button', { name: 'Update the app now' }).click()
    await reloaded
    const registration = () => page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration()
      return { waiting: Boolean(r?.waiting), active: await (await fetch(r!.active!.scriptURL)).text() }
    })
    await expect.poll(() => registration().then((r) => !r.waiting && r.active.endsWith('// newer version')).catch(() => false)).toBe(true)
  } finally {
    writeFileSync(SW, original)
  }
})
