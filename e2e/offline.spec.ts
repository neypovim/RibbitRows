import { expect, test } from '@playwright/test'

const BASE = process.env.BASE_PATH || '/RibbitRows/'

test(`works offline under ${BASE}`, async ({ page, context, request }) => {
  const manifest = await (await request.get('manifest.webmanifest')).json()
  expect(manifest.start_url).toBe(BASE)
  expect(manifest.scope).toBe(BASE)
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true)

  await page.goto('')
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  expect(new URL(scope).pathname).toBe(BASE)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ribbit Rows' })).toBeVisible()
  const fonts = await page.evaluate(async () => {
    const loaded = [['Bricolage Grotesque', 'Rows'], ['DM Sans', 'Rows'], ['Ubuntu Sans', 'Ряд']].map(([family, text]) =>
      document.fonts.load(`700 16px "${family}"`, text),
    )
    return (await Promise.all(loaded)).map((faces) => faces.length)
  })
  expect(fonts).toEqual([1, 1, 1])
})
