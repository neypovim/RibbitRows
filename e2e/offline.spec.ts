import { expect, test } from '@playwright/test'

test('works offline under /RibbitRows/', async ({ page, context, request }) => {
  const manifest = await (await request.get('manifest.webmanifest')).json()
  expect(manifest.start_url).toBe('/RibbitRows/')
  expect(manifest.scope).toBe('/RibbitRows/')
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true)

  await page.goto('')
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  expect(new URL(scope).pathname).toBe('/RibbitRows/')

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ribbit Rows' })).toBeVisible()
})
