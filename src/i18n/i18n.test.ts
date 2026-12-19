import { expect, it } from 'vitest'
import { translate } from '.'
import { en } from './en'
import { uk, ukEmbroidery } from './uk'

it('uses the same placeholders in both languages', () => {
  const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
  for (const key of Object.keys(en) as (keyof typeof en)[]) expect(placeholders(uk[key]), key).toEqual(placeholders(en[key]))
  for (const [key, value] of Object.entries(ukEmbroidery)) expect(placeholders(value), key).toEqual(placeholders(en[key as keyof typeof en]))
})

it('fills in values', () => {
  expect(translate('en', 'rowsProgress', { done: 0, total: 106 })).toBe('Rows: 0 / 106')
})
