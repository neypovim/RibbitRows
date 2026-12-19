import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react'
import { en, type Messages } from './en'
import type { Craft } from '../domain/types'
import { uk, ukEmbroidery } from './uk'

export type Language = 'uk' | 'en'
export type MessageKey = keyof Messages
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string

const dictionaries: Record<Language, Messages> = { en, uk }
const STORAGE_KEY = 'ribbit-rows.language'

export function translate(language: Language, key: MessageKey, values: Record<string, string | number> = {}, craft?: Craft): string {
  const special = language === 'uk' && craft === 'embroidery' ? ukEmbroidery[key] : undefined
  return (special ?? dictionaries[language][key]).replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match))
}

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'uk' || saved === 'en') return saved
  } catch {
    // Storage may be blocked. The language of the browser is used instead.
  }
  return navigator.language.toLowerCase().startsWith('uk') ? 'uk' : 'en'
}

interface I18n {
  language: Language
  setLanguage: (language: Language) => void
  t: Translate
  /** Wording for a craft, for texts that mention stitches. */
  forCraft: (craft: Craft) => Translate
  formatSize: (bytes: number) => string
  formatDate: (time: number) => string
}

const I18nContext = createContext<I18n | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(initialLanguage)

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const value = useMemo<I18n>(
    () => ({
      language,
      setLanguage: (next) => {
        try {
          localStorage.setItem(STORAGE_KEY, next)
        } catch {
          // The choice still works, but only until the page is closed.
        }
        setLanguage(next)
      },
      t: (key, values) => translate(language, key, values),
      forCraft: (craft) => (key, values) => translate(language, key, values, craft),
      formatSize: (bytes) =>
        bytes < 1_000_000
          ? new Intl.NumberFormat(language, { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 0 }).format(Math.ceil(bytes / 1000))
          : new Intl.NumberFormat(language, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 }).format(bytes / 1_000_000),
      formatDate: (time) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(time),
    }),
    [language],
  )
  return <I18nContext value={value}>{children}</I18nContext>
}

export function useI18n(): I18n {
  const value = use(I18nContext)
  if (!value) throw new Error('I18nProvider is missing')
  return value
}
