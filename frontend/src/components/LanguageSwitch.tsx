import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'

const LABELS: Record<(typeof LANGUAGES)[number], string> = { en: 'English', ar: 'العربية' }

export function LanguageSwitch({ inverted = false }: { inverted?: boolean }) {
  const { t, i18n } = useTranslation()
  return (
    <div role="group" aria-label={t('header.language')} className="flex gap-1">
      {LANGUAGES.map((language) => {
        const active = i18n.resolvedLanguage === language
        return (
          <button
            key={language}
            type="button"
            lang={language}
            data-testid={`lang-${language}`}
            aria-pressed={active}
            onClick={() => void i18n.changeLanguage(language)}
            className={`rounded px-2 py-1 text-sm ${
              active
                ? inverted
                  ? 'bg-white text-ink'
                  : 'bg-ink text-white'
                : inverted
                  ? 'text-white underline-offset-4 hover:underline'
                  : 'text-ink underline-offset-4 hover:underline'
            }`}
          >
            {LABELS[language]}
          </button>
        )
      })}
    </div>
  )
}
