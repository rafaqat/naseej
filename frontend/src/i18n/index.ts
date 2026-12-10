import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { ar } from './ar'
import { en } from './en'

export const LANGUAGES = ['en', 'ar'] as const
export type Language = (typeof LANGUAGES)[number]

const STORAGE_KEY = 'naseej.language'

function storedLanguage(): Language {
  const value = globalThis.localStorage?.getItem(STORAGE_KEY)
  return value === 'ar' ? 'ar' : 'en'
}

export function applyDocumentLanguage(language: string): void {
  const root = document.documentElement
  root.lang = language
  root.dir = i18n.dir(language)
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: storedLanguage(),
  fallbackLng: 'en',
  supportedLngs: LANGUAGES,
  interpolation: { escapeValue: false },
})

applyDocumentLanguage(i18n.language)
i18n.on('languageChanged', (language) => {
  applyDocumentLanguage(language)
  globalThis.localStorage?.setItem(STORAGE_KEY, language)
})

export default i18n
