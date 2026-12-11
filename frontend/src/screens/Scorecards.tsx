import { ArrowRight, FlaskConical, ShieldAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useScorecards } from '../api/queries'
import type { Scorecard } from '../api/types'
import { BcfLinks } from '../components/CheckResults'
import { EmptyState, ErrorNote, Loading, PageHeader, useFormatters } from '../components/ui'
import { useWorkspace } from '../session'

function byCompany(scorecards: Scorecard[]): Scorecard[][] {
  const groups = new Map<string, Scorecard[]>()
  for (const card of [...scorecards].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    groups.set(card.company.id, [...(groups.get(card.company.id) ?? []), card])
  }
  return [...groups.values()]
}

export function ScorecardsScreen() {
  const { t } = useTranslation()
  const { programme } = useWorkspace()
  const scorecards = useScorecards(programme.id)

  return (
    <>
      <PageHeader title={t('scorecards.title')} intro={t('scorecards.intro')} />
      {scorecards.isPending ? (
        <Loading />
      ) : scorecards.isError ? (
        <ErrorNote error={scorecards.error} />
      ) : scorecards.data.length === 0 ? (
        <EmptyState title={t('scorecards.empty')} hint={t('scorecards.emptyHint')} />
      ) : (
        <div className="space-y-10">
          {byCompany(scorecards.data).map((cards) => (
            <CompanyScorecards key={cards[0]!.company.id} cards={cards} />
          ))}
        </div>
      )}
    </>
  )
}

function PassRate({
  before,
  after,
}: {
  before: number | null | undefined
  after: number | null | undefined
}) {
  const { t } = useTranslation()
  const { percent } = useFormatters()
  const show = (value: number | null | undefined) => percent(value) ?? t('scorecards.notChecked')
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      <span className="text-grey-600">{show(before)}</span>
      <ArrowRight className="size-4 text-grey-600 rtl:-scale-x-100" aria-hidden />
      <strong className="text-lg">{show(after)}</strong>
    </span>
  )
}

function Provenance({ card }: { card: Scorecard }) {
  const { t } = useTranslation()
  const { percent } = useFormatters()
  if (!card.is_generated) {
    return (
      <span className="text-sm text-grey-600" data-testid="real-file-label">
        {t('scorecards.realFile')}
      </span>
    )
  }
  return (
    <span
      className="inline-flex flex-wrap items-center gap-x-3 text-sm"
      data-testid="generated-label"
    >
      <span className="inline-flex items-center gap-1 text-grey-600">
        <FlaskConical className="size-4" aria-hidden />
        {t('scorecards.generated')}
      </span>
      {card.recall !== null && card.recall !== undefined && (
        <span>
          {t('scorecards.recall')}: <strong className="tabular-nums">{percent(card.recall)}</strong>
        </span>
      )}
      {card.precision !== null && card.precision !== undefined && (
        <span>
          {t('scorecards.precision')}:{' '}
          <strong className="tabular-nums">{percent(card.precision)}</strong>
        </span>
      )}
    </span>
  )
}

function CompanyScorecards({ cards }: { cards: Scorecard[] }) {
  const { t } = useTranslation()
  const { date } = useFormatters()
  const company = cards[0]!.company
  return (
    <section data-testid="company-scorecards" data-company={company.name}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold">{company.name}</h2>
        <span className="text-sm text-grey-600">
          {t('scorecards.uploads', { count: cards.length })}
        </span>
      </div>
      <div className="overflow-x-auto rounded-lg border border-grey-200">
        <table className="w-full text-start text-sm">
          <thead className="bg-grey-100 text-start">
            <tr>
              <th className="px-3 py-2 text-start font-semibold">{t('scorecards.file')}</th>
              <th className="px-3 py-2 text-start font-semibold">{t('scorecards.passRate')}</th>
              <th className="px-3 py-2 text-end font-semibold">{t('scorecards.recovered')}</th>
              <th className="px-3 py-2 text-end font-semibold">{t('scorecards.autoRecovered')}</th>
              <th className="px-3 py-2 text-end font-semibold">{t('scorecards.unmapped')}</th>
              <th className="px-3 py-2 text-end font-semibold">{t('scorecards.reclassified')}</th>
              <th className="px-3 py-2 text-end font-semibold">{t('scorecards.score')}</th>
              <th
                className="border-s border-grey-200 px-3 py-2 text-start font-semibold"
                data-testid="hygiene-header"
              >
                {t('scorecards.hygiene')}
                <span className="block font-normal text-grey-600">
                  {t('scorecards.hygieneHint')}
                </span>
              </th>
              <th className="px-3 py-2 text-start font-semibold">{t('scorecards.bcf')}</th>
            </tr>
          </thead>
          <tbody>
            {cards.map((card) => (
              <tr
                key={card.id}
                className="border-t border-grey-200 align-top"
                data-testid="scorecard-row"
                data-upload-id={card.upload_id}
                data-file-name={card.file_name}
                data-auto-recovered={card.auto_recovered_props}
                data-pass-before={card.ids_pass_rate_before ?? ''}
                data-pass-after={card.ids_pass_rate_after ?? ''}
                data-hygiene-before={card.hygiene_pass_rate_before ?? ''}
                data-hygiene-after={card.hygiene_pass_rate_after ?? ''}
              >
                <td className="px-3 py-3">
                  <bdi dir="ltr" className="block font-semibold break-all">
                    {card.file_name}
                  </bdi>
                  <span className="block text-grey-600">{date(card.created_at)}</span>
                  <Provenance card={card} />
                </td>
                <td className="px-3 py-3">
                  <PassRate before={card.ids_pass_rate_before} after={card.ids_pass_rate_after} />
                </td>
                <td className="px-3 py-3 text-end tabular-nums">{card.recovered_props}</td>
                <td
                  className="px-3 py-3 text-end font-semibold tabular-nums"
                  data-testid="auto-recovered"
                >
                  {card.auto_recovered_props}
                </td>
                <td className="px-3 py-3 text-end tabular-nums">
                  {card.unmapped_props}
                  {!!card.unmapped_safety_critical && (
                    <span className="mt-1 flex items-center justify-end gap-1 text-brand">
                      <ShieldAlert className="size-4" aria-hidden />
                      {t('scorecards.unmappedSafety', { count: card.unmapped_safety_critical })}
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-end tabular-nums">{card.reclassified_elements}</td>
                <td className="px-3 py-3 text-end font-semibold tabular-nums">
                  {Math.round(card.score)}
                </td>
                <td className="border-s border-grey-200 px-3 py-3" data-testid="hygiene-rate">
                  <PassRate
                    before={card.hygiene_pass_rate_before}
                    after={card.hygiene_pass_rate_after}
                  />
                </td>
                <td className="px-3 py-3">
                  <BcfLinks uploadId={card.upload_id} fileName={card.file_name} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
