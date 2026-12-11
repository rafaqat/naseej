import { CircleCheck, CircleX, FileCheck2, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { useCreateRuleSet, useDraftRuleSet, useRuleSets } from '../api/queries'
import type { IdsSpecificationSummary, RuleSet, RuleSetDraft } from '../api/types'
import {
  Code,
  EmptyState,
  ErrorNote,
  Loading,
  PageHeader,
  buttonClass,
  fieldClass,
  useFormatters,
} from '../components/ui'
import { useWorkspace } from '../session'

const DRAFT_MAX_LENGTH = 4000
const NAME_MAX_LENGTH = 100

export function RulesScreen() {
  const { t } = useTranslation()
  const { date } = useFormatters()
  const { programme, access } = useWorkspace()
  const ruleSets = useRuleSets(programme.id)
  const sorted = (ruleSets.data ?? [])
    .filter((ruleSet) => ruleSet.kind === 'programme')
    .sort((a, b) => Number(b.active) - Number(a.active) || b.created_at.localeCompare(a.created_at))
  const baseline = ruleSets.data?.find((ruleSet) => ruleSet.kind === 'baseline')
  const activeSpecs = sorted.find((ruleSet) => ruleSet.active)?.specifications ?? []

  return (
    <>
      <PageHeader title={t('rules.title')} intro={t('rules.intro')} />
      {access.canManageRules ? (
        <div className="mb-8 grid items-start gap-6 xl:grid-cols-2">
          <RuleSetForm programmeId={programme.id} />
          <DraftPanel programmeId={programme.id} />
        </div>
      ) : (
        <p className="mb-6 text-grey-600">{t('rules.readOnly')}</p>
      )}
      {ruleSets.isPending ? (
        <Loading />
      ) : ruleSets.isError ? (
        <ErrorNote error={ruleSets.error} />
      ) : (
        <>
          {sorted.length === 0 ? (
            <EmptyState title={t('rules.empty')} />
          ) : (
            <ul className="divide-y divide-grey-200 rounded-lg border border-grey-200">
              {sorted.map((ruleSet) => (
                <li
                  key={ruleSet.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3"
                  data-testid="rule-set"
                  data-active={ruleSet.active}
                  data-name={ruleSet.name}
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
          {activeSpecs.length > 0 && (
            <section className="mt-8" data-testid="active-specifications">
              <h2 className="mb-3 text-lg font-bold">{t('rules.specifications')}</h2>
              <SpecificationList specifications={activeSpecs} />
            </section>
          )}
          {baseline && <BaselineRules ruleSet={baseline} />}
        </>
      )}
    </>
  )
}

function BaselineRules({ ruleSet }: { ruleSet: RuleSet }) {
  const { t } = useTranslation()
  return (
    <section
      className="mt-10 border-t border-grey-200 pt-8"
      aria-labelledby="baseline-title"
      data-testid="baseline-rules"
    >
      <h2 id="baseline-title" className="text-lg font-bold">
        {t('rules.baseline.title')}
      </h2>
      <p className="mt-1 max-w-3xl" data-testid="baseline-summary">
        {t('rules.baseline.summary')}
      </p>
      {ruleSet.specification_count !== undefined && (
        <p className="mt-1 text-sm text-grey-600" data-testid="baseline-count">
          {t('rules.specs', { count: ruleSet.specification_count })}
        </p>
      )}
      <p className="mt-1 mb-3 text-sm text-grey-600" data-testid="baseline-source">
        {t('rules.baseline.source')}
      </p>
      <SpecificationList specifications={ruleSet.specifications ?? []} />
    </section>
  )
}

function SpecificationList({ specifications }: { specifications: IdsSpecificationSummary[] }) {
  const { t } = useTranslation()
  return (
    <ol className="space-y-3">
      {specifications.map((spec, i) => (
        <li
          key={i}
          className="rounded border border-grey-200 p-3 text-sm"
          data-testid="specification"
        >
          <p className="font-semibold">{spec.name}</p>
          <p>
            <span className="text-grey-600">{t('rules.applicability')}: </span>
            <Code>{spec.applicability}</Code>
          </p>
          {spec.requirements.length > 0 && (
            <>
              <p className="text-grey-600">{t('rules.requirements')}:</p>
              <ul className="list-disc ps-6">
                {spec.requirements.map((requirement, j) => (
                  <li key={j}>
                    <Code>{requirement}</Code>
                  </li>
                ))}
              </ul>
            </>
          )}
        </li>
      ))}
    </ol>
  )
}

// A 422 from IDS validation lists each ids.xsd error in error.details.
function RuleSetError({ error }: { error: unknown }) {
  const { t } = useTranslation()
  if (!(error instanceof ApiError) || error.details.length === 0) return <ErrorNote error={error} />
  return (
    <div role="alert" className="text-brand" data-testid="ids-errors">
      <p className="flex items-center gap-2 font-semibold">
        <CircleX className="size-4 shrink-0" aria-hidden />
        {t('rules.schemaErrors')}
      </p>
      <ul className="mt-1 list-disc ps-10">
        {error.details.map((detail, i) => (
          <li key={i}>
            <Code>{detail}</Code>
          </li>
        ))}
      </ul>
    </div>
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
      className="space-y-3 rounded-lg border border-grey-200 p-5"
    >
      <h2 className="font-bold">{t('rules.uploadTitle')}</h2>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">{t('rules.name')}</span>
        <input
          className={fieldClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
          data-testid="ids-name"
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
        data-testid="ids-submit"
      >
        {create.isPending ? t('rules.submitting') : t('rules.submit')}
      </button>
      {invalid && (
        <p role="alert" className="text-brand">
          {t('rules.onlyIds')}
        </p>
      )}
      {create.isSuccess && <p role="status">{t('rules.uploaded')}</p>}
      {create.isError && <RuleSetError error={create.error} />}
    </form>
  )
}

function DraftPanel({ programmeId }: { programmeId: string }) {
  const { t } = useTranslation()
  const draft = useDraftRuleSet(programmeId)
  const create = useCreateRuleSet(programmeId)
  const [text, setText] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!text.trim()) return
    create.reset()
    draft.mutate(text.trim())
  }

  function use(result: RuleSetDraft) {
    const name =
      result.text.length > NAME_MAX_LENGTH
        ? `${result.text.slice(0, NAME_MAX_LENGTH - 1)}…`
        : result.text
    create.mutate({ xml: result.xml, name }, { onSuccess: () => draft.reset() })
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border border-grey-200 p-5"
      data-testid="draft-panel"
    >
      <h2 className="flex items-center gap-2 font-bold">
        <Sparkles className="size-4" aria-hidden />
        {t('rules.draft.title')}
      </h2>
      <p className="text-sm text-grey-600">{t('rules.draft.hint')}</p>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">{t('rules.draft.label')}</span>
        <textarea
          className={fieldClass}
          rows={3}
          maxLength={DRAFT_MAX_LENGTH}
          placeholder={t('rules.draft.placeholder')}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            draft.reset()
          }}
          data-testid="draft-text"
        />
      </label>
      <button
        type="submit"
        className={buttonClass.secondary}
        disabled={!text.trim() || draft.isPending}
        data-testid="draft-submit"
      >
        {draft.isPending ? t('rules.draft.submitting') : t('rules.draft.submit')}
      </button>
      {draft.isError && <DraftError error={draft.error} />}
      {draft.data && (
        <DraftResult result={draft.data} saving={create.isPending} onUse={() => use(draft.data)} />
      )}
      {create.isError && <RuleSetError error={create.error} />}
      {create.isSuccess && (
        <p role="status" data-testid="draft-used">
          {t('rules.draft.used')}
        </p>
      )}
    </form>
  )
}

function DraftError({ error }: { error: Error }) {
  const { t } = useTranslation()
  if (error instanceof ApiError && error.code === 'AI_UNAVAILABLE') {
    return (
      <div
        role="alert"
        className="rounded border border-grey-300 p-3"
        data-testid="draft-unavailable"
      >
        <p className="font-semibold">{t('rules.draft.unavailable')}</p>
        <p>{error.message}</p>
      </div>
    )
  }
  return <RuleSetError error={error} />
}

function DraftResult({
  result,
  saving,
  onUse,
}: {
  result: RuleSetDraft
  saving: boolean
  onUse: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3 border-t border-grey-200 pt-3" data-testid="draft-result">
      <div className="flex flex-wrap items-center gap-3">
        {result.valid ? (
          <span
            className="inline-flex items-center gap-1 rounded border border-ink px-2 py-0.5 text-sm font-semibold"
            data-testid="draft-validity"
            data-valid="true"
          >
            <CircleCheck className="size-4" aria-hidden />
            {t('rules.draft.valid')}
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1 rounded border border-brand px-2 py-0.5 text-sm font-semibold text-brand"
            data-testid="draft-validity"
            data-valid="false"
          >
            <CircleX className="size-4" aria-hidden />
            {t('rules.draft.invalid')}
          </span>
        )}
        {result.proposed_by && (
          <span className="text-sm text-grey-600">
            {t(`rules.draft.proposedBy.${result.proposed_by}`)}
          </span>
        )}
      </div>
      <SpecificationList specifications={result.specifications} />
      {result.errors.length > 0 && (
        <div className="text-brand">
          <p className="font-semibold">{t('rules.draft.errors')}</p>
          <ul className="list-disc ps-6">
            {result.errors.map((error, i) => (
              <li key={i}>
                <Code>{error}</Code>
              </li>
            ))}
          </ul>
        </div>
      )}
      <details className="rounded border border-grey-200 p-3" data-testid="draft-xml">
        <summary className="cursor-pointer text-sm font-semibold">{t('rules.draft.xml')}</summary>
        <pre
          dir="ltr"
          className="mt-2 max-h-80 overflow-auto font-mono text-sm whitespace-pre-wrap"
        >
          {result.xml}
        </pre>
      </details>
      <button
        type="button"
        className={buttonClass.primary}
        disabled={!result.valid || saving}
        onClick={onUse}
        data-testid="draft-use"
      >
        {saving ? t('rules.draft.using') : t('rules.draft.use')}
      </button>
    </div>
  )
}
