import { FileCheck2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useCreateRuleSet, useRuleSets } from '../api/queries'
import {
  EmptyState,
  ErrorNote,
  Loading,
  PageHeader,
  buttonClass,
  useFormatters,
} from '../components/ui'
import { useWorkspace } from '../session'

export function RulesScreen() {
  const { t } = useTranslation()
  const { date } = useFormatters()
  const { programme, access } = useWorkspace()
  const ruleSets = useRuleSets(programme.id)
  const sorted = [...(ruleSets.data ?? [])].sort(
    (a, b) => Number(b.active) - Number(a.active) || b.created_at.localeCompare(a.created_at),
  )

  return (
    <>
      <PageHeader title={t('rules.title')} intro={t('rules.intro')} />
      {access.canManageRules ? (
        <RuleSetForm programmeId={programme.id} />
      ) : (
        <p className="mb-6 text-grey-600">{t('rules.readOnly')}</p>
      )}
      {ruleSets.isPending ? (
        <Loading />
      ) : ruleSets.isError ? (
        <ErrorNote error={ruleSets.error} />
      ) : sorted.length === 0 ? (
        <EmptyState title={t('rules.empty')} />
      ) : (
        <ul className="divide-y divide-grey-200 rounded-lg border border-grey-200">
          {sorted.map((ruleSet) => (
            <li
              key={ruleSet.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3"
              data-testid="rule-set"
            >
              <FileCheck2 className="size-5" aria-hidden />
              <span className="font-semibold">{ruleSet.name}</span>
              <span
                className={`rounded px-2 py-0.5 text-sm ${ruleSet.active ? 'bg-ink text-white' : 'border border-grey-300 text-grey-600'}`}
              >
                {ruleSet.active ? t('rules.active') : t('rules.inactive')}
              </span>
              {ruleSet.specification_count !== undefined && (
                <span className="text-sm text-grey-600">
                  {t('rules.specs', { count: ruleSet.specification_count })}
                </span>
              )}
              <span className="ms-auto text-sm text-grey-600">{date(ruleSet.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function RuleSetForm({ programmeId }: { programmeId: string }) {
  const { t } = useTranslation()
  const create = useCreateRuleSet(programmeId)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [formKey, setFormKey] = useState(0)
  const invalid = file !== null && !/\.(ids|xml)$/i.test(file.name)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!file || invalid) return
    create.mutate(
      { file, name },
      {
        onSuccess: () => {
          setFile(null)
          setName('')
          setFormKey((k) => k + 1)
        },
      },
    )
  }

  return (
    <form
      key={formKey}
      onSubmit={submit}
      className="mb-8 space-y-3 rounded-lg border border-grey-200 p-5"
    >
      <h2 className="font-bold">{t('rules.uploadTitle')}</h2>
      <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{t('rules.name')}</span>
          <input
            className="w-full rounded border border-grey-300 px-3 py-2 text-base focus:border-ink focus:outline-none"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{t('rules.file')}</span>
          <input
            type="file"
            accept=".ids,.xml"
            className="block w-full text-sm file:me-3 file:rounded file:border file:border-ink file:bg-white file:px-3 file:py-1.5 file:text-sm"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            data-testid="ids-input"
          />
        </label>
        <button
          type="submit"
          className={buttonClass.primary}
          disabled={!file || invalid || create.isPending}
        >
          {create.isPending ? t('rules.submitting') : t('rules.submit')}
        </button>
      </div>
      {invalid && (
        <p role="alert" className="text-brand">
          {t('rules.onlyIds')}
        </p>
      )}
      {create.isSuccess && <p role="status">{t('rules.uploaded')}</p>}
      {create.isError && <ErrorNote error={create.error} />}
    </form>
  )
}
