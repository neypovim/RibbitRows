import { afterEach, expect, it, vi } from 'vitest'
import { isPersisted, requestPersistence, storageInfo } from './storage'

const stub = (storage?: object) => vi.stubGlobal('navigator', { storage })
/** A browser that grants or refuses, and remembers it. */
function browser(grants: boolean) {
  let persisted = false
  const persist = vi.fn(async () => (persisted = grants))
  stub({ persist, persisted: async () => persisted, estimate: async () => ({ usage: 1500, quota: 2_000_000 }) })
  return persist
}
const failing = async () => {
  throw new Error('blocked')
}
afterEach(() => vi.unstubAllGlobals())

it('tells that the storage is protected once the browser has agreed', async () => {
  browser(true)
  expect(await storageInfo()).toEqual({ supported: true, persisted: false, usageBytes: 1500, quotaBytes: 2_000_000 })
  expect(await requestPersistence()).toBe(true)
  expect(await storageInfo()).toEqual({ supported: true, persisted: true, usageBytes: 1500, quotaBytes: 2_000_000 })
})

it('tells when the browser has refused', async () => {
  browser(false)
  expect(await requestPersistence()).toBe(false)
  expect(await storageInfo()).toEqual({ supported: true, persisted: false, usageBytes: 1500, quotaBytes: 2_000_000 })
})

it('only reads, and never asks for protection itself', async () => {
  const persist = browser(true)
  await storageInfo()
  expect(persist).not.toHaveBeenCalled()
})

it('works in browsers without any of it', async () => {
  for (const storage of [undefined, {}]) {
    stub(storage)
    expect(await requestPersistence()).toBe(false)
    expect(await storageInfo()).toEqual({ supported: false, persisted: false, usageBytes: null, quotaBytes: null })
  }
})

it('gives what it can when a part fails or is left out', async () => {
  stub({ persist: failing, persisted: failing, estimate: async () => ({ usage: 0 }) })
  expect([await requestPersistence(), await isPersisted()]).toEqual([false, false])
  expect(await storageInfo()).toEqual({ supported: true, persisted: false, usageBytes: 0, quotaBytes: null })
  stub({ persist: async () => true, persisted: async () => true, estimate: failing })
  expect(await storageInfo()).toEqual({ supported: true, persisted: true, usageBytes: null, quotaBytes: null })
})
