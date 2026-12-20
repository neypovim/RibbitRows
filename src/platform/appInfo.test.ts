import { expect, it } from 'vitest'
import pkg from '../../package.json' with { type: 'json' }
import { getAppInfo } from './appInfo'

it('gives the version of package.json', () => {
  const { version } = getAppInfo()
  expect(version).toMatch(/^\d+\.\d+\.\d+(-[\w.]+)?$/)
  expect(version).toBe(pkg.version)
})
