import { Globe, Search } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApprovedRules, usePromoteRule } from '../api/queries'
import type { MappingRule } from '../api/types'
import { ConfirmDialog } from '../components/Dialog'
import {
  Code,
  EmptyState,
  ErrorNote,
  Loading,
  PageHeader,
  SafetyFlag,
  buttonClass,
  useFormatters,
} from '../components/ui'
import { describeChain } from '../domain/transforms'
import { useWorkspace } from '../session'

export function LibraryScreen() {
  const { t } = useTranslation()
  const { date } = useFormatters()
  const { programme, access } = useWorkspace()
  const [q, setQ] = useState('')
  const rules = useApprovedRules(programme.id, useDeferredValue(q))
  const [promoting, setPromoting] = useState<MappingRule | null>(null)

  return (
    <>
      <PageHeader title={t('library.title')} intro={t('library.intro')} />
      <label className="mb-6 flex max-w-md items-center gap-2 rounded border border-grey-300 px-3 py-2 focus-within:border-ink">
        <Search className="size-4 text-grey-600" aria-hidden />
        <span className="sr-only">{t('library.search')}</span>
        <input
          type="search"
          className="w-full bg-transparent text-base focus:outline-none"
          placeholder={t('library.searchPlaceholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-testid="library-search"
        />
      </label>
      {rules.isPending ? (
        <Loading />
      ) : rules.isError ? (
        <ErrorNote error={rules.error} />
      ) : rules.data.length === 0 ? (
        <EmptyState title={t('library.empty')} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-grey-200">
          <table className="w-full text-sm">
            <thead className="bg-grey-100">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t('library.source')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('library.outcome')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('library.targets')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('library.approver')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('library.date')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('library.applied')}</th>
                {access.canAdminister && <th className="px-3 py-2" />}
              </tr>
            </thead>
            <tbody>
              {rules.data.map((rule) => (
                <tr
                  key={rule.id}
                  className="border-t border-grey-200 align-top"
                  data-testid="library-row"
                >
                  <td className="px-3 py-3">
                    <Code>
                      {rule.source.source_pset}.{rule.source.source_prop}
                    </Code>
                    <span className="block text-grey-600">
                      <Code>
                        {[
                          rule.source.source_tool,
                          rule.source.source_unit,
                          rule.source.applies_to_ifc_class,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Code>
                    </span>
                    {rule.safety_critical && (
                      <span className="mt-1 block">
                        <SafetyFlag />
                      </span>
                    )}
                    {rule.programme_id === null && (
                      <span
                        className="mt-1 inline-flex items-center gap-1 rounded border border-ink px-2 py-0.5"
                        data-testid="all-programmes"
                      >
                        <Globe className="size-4" aria-hidden />
                        {t('library.allProgrammes')}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3">{t(`review.outcome.${rule.outcome}`)}</td>
                  <td className="px-3 py-3">
                    {rule.targets.map((target, i) => (
                      <span key={i} className="block">
                        <Code>{target.concept.label}</Code>
                        {target.concept.is_extension && (
                          <span className="ms-2 text-grey-600">{t('review.notStandard')}</span>
                        )}
                        {target.transforms.length > 0 && (
                          <span className="block text-grey-600">
                            <Code>{describeChain(target.transforms).join(' › ')}</Code>
                          </span>
                        )}
                      </span>
                    ))}
                  </td>
                  <td className="px-3 py-3">{rule.approved_by ?? '∅'}</td>
                  <td className="px-3 py-3">{date(rule.approved_at)}</td>
                  <td className="px-3 py-3 text-end tabular-nums">{rule.times_applied ?? 0}</td>
                  {access.canAdminister && (
                    <td className="px-3 py-3 text-end">
                      {canPromote(rule) && (
                        <button
                          type="button"
                          className={buttonClass.secondary}
                          onClick={() => setPromoting(rule)}
                          data-testid="promote-button"
                        >
                          <Globe className="size-4" aria-hidden />
                          {t('library.promote')}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {promoting && <PromoteDialog rule={promoting} onClose={() => setPromoting(null)} />}
    </>
  )
}

// The API refuses to promote a safety-critical rule; it stays with the programme that approved it.
function canPromote(rule: MappingRule): boolean {
  return rule.status === 'approved' && !rule.safety_critical && rule.programme_id !== null
}

function PromoteDialog({ rule, onClose }: { rule: MappingRule; onClose: () => void }) {
  const { t } = useTranslation()
  const promote = usePromoteRule()
  return (
    <ConfirmDialog
      title={t('library.promoteTitle')}
      body={t('library.promoteBody', {
        source: `${rule.source.source_pset}.${rule.source.source_prop}`,
      })}
      confirmLabel={t('library.promote')}
      pendingLabel={t('library.promoting')}
      pending={promote.isPending}
      error={promote.error}
      onConfirm={() => promote.mutate(rule.id, { onSuccess: onClose })}
      onCancel={onClose}
    />
  )
}
