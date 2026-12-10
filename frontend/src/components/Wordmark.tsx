import { BRAND } from '../brand'

export function Wordmark({ inverted = false }: { inverted?: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-2" data-testid="wordmark">
      <span
        className={`font-wordmark text-xl font-bold tracking-[0.18em] ${inverted ? 'text-white' : 'text-ink'}`}
        dir="ltr"
      >
        {BRAND.wordmark}
      </span>
      <span className="font-arabic text-xl font-bold text-brand" lang="ar" dir="rtl">
        {BRAND.nameAr}
      </span>
    </span>
  )
}
