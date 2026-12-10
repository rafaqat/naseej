import { ArrowRight, Check, CircleX, ExternalLink, Pencil, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApproveRule, useBulkApprove, useRejectRule, useReviewQueue } from '../api/queries'
import type { MappingRule, Proposal, ReviewGroup, Target } from '../api/types'
import {
  Code,
  ConfidenceBar,
  EmptyState,
  ErrorNote,
  Loading,
  PageHeader,
  SafetyFlag,
  buttonClass,
  formatValue,
  useFormatters,
} from '../components/ui'
import {
  alternatives,
  approvedRule,
  bulkEligibleCount,
  isBulkEligible,
  isSafetyCritical,
  primaryProposal,
} from '../domain/review'
import { describeChain } from '../domain/transforms'
import { useWorkspace } from '../session'
import { EditRuleDialog } from './EditRuleDialog'

type Decision = { group: ReviewGroup; rule: MappingRule }

export function ReviewScreen() {
  const { t } = useTranslation()
  const { programme, user, access } = useWorkspace()
  const queue = useReviewQueue(programme.id)
  const bulk = useBulkApprove(programme.id)
  // Approved groups leave the server's queue; keep them on screen so the approver stays visible.
  const [decided, setDecided] = useState<Decision[]>([])
  const [editing, setEditing] = useState<{ group: ReviewGroup; proposal: Proposal } | null>(null)

  const groups = queue.data ?? []
  const decidedKeys = new Set(decided.map((d) => d.group.key))
  const serverDecided: Decision[] = groups.flatMap((group) => {
    const rule = approvedRule(group)
    return rule && !decidedKeys.has(group.key) ? [{ group, rule }] : []
  })
  const pending = groups.filter((g) => !decidedKeys.has(g.key) && !approvedRule(g))
  const allDecided = [...decided, ...serverDecided]
  const eligible = bulkEligibleCount(pending)

  const record = (group: ReviewGroup, rule: MappingRule) =>
    setDecided((list) => [{ group, rule }, ...list.filter((d) => d.group.key !== group.key)])

  function bulkApprove() {
    const taken = pending.flatMap((group) => {
      const proposal = group.proposals.find(isBulkEligible)
      return proposal ? [{ group, proposal }] : []
    })
    bulk.mutate(undefined, {
      onSuccess: () => {
        const now = new Date().toISOString()
        setDecided((list) => [
          ...taken.map(({ group, proposal }) => ({
            group,
            rule: {
              ...proposal.rule,
              status: 'approved' as const,
              approved_by: user.name,
              approved_at: now,
            },
          })),
          ...list,
        ])
      },
    })
  }

  return (
    <>
      <PageHeader
        title={t('review.title')}
        intro={t('review.intro')}
        actions={
          access.canDecide && (
            <div className="flex flex-col items-end gap-1">
              <button
                type="button"
                className={buttonClass.primary}
                disabled={eligible === 0 || bulk.isPending}
                onClick={bulkApprove}
                data-testid="bulk-approve"
              >
                <Check className="size-4" aria-hidden />
                {t('review.bulkApprove', { count: eligible })}
              </button>
              <span className="text-sm text-grey-600">{t('review.bulkHint')}</span>
              {bulk.data && (
                <span className="text-sm font-semibold" role="status" data-testid="bulk-result">
                  {t('review.bulkDone', {
                    approved: bulk.data.approved,
                    skipped: bulk.data.skipped_safety_critical,
                  })}
                </span>
              )}
              {bulk.isError && <ErrorNote error={bulk.error} />}
            </div>
          )
        }
      />
      {!access.canDecide && <p className="mb-4 text-grey-600">{t('review.readOnly')}</p>}
      {queue.isPending ? (
        <Loading />
      ) : queue.isError ? (
        <ErrorNote error={queue.error} />
      ) : (
        <>
          {pending.length === 0 ? (
            <EmptyState title={t('review.empty')} hint={t('review.emptyHint')} />
          ) : (
            <div className="space-y-6" data-testid="review-pending">
              {pending.map((group) => (
                <GroupCard
                  key={group.key}
                  group={group}
                  canDecide={access.canDecide}
                  onApproved={(rule) => record(group, rule)}
                  onEdit={(proposal) => setEditing({ group, proposal })}
                />
              ))}
            </div>
          )}
          {allDecided.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-3 text-lg font-bold">{t('review.decided')}</h2>
              <ul
                className="divide-y divide-grey-200 rounded-lg border border-grey-200"
                data-testid="review-decided"
              >
                {allDecided.map(({ group, rule }) => (
                  <DecidedRow key={group.key} group={group} rule={rule} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {editing && (
        <EditRuleDialog
          programmeId={programme.id}
          group={editing.group}
          proposal={editing.proposal}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

function SourceField({ group }: { group: ReviewGroup }) {
  const { t } = useTranslation()
  const { source } = group
  return (
    <div className="space-y-1">
      <p className="text-sm text-grey-600">{t('review.source')}</p>
      <p className="text-lg font-semibold">
        <Code>
          {source.source_pset}.{source.source_prop}
        </Code>
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
        <dt className="text-grey-600">{t('review.unit')}</dt>
        <dd>
          <Code>{source.source_unit ?? '∅'}</Code>
        </dd>
        <dt className="text-grey-600">{t('review.tool')}</dt>
        <dd>
          <Code>{source.source_tool ?? '∅'}</Code>
        </dd>
        <dt className="text-grey-600">{t('review.classes')}</dt>
        <dd>
          <Code>{group.ifc_classes.join(', ') || '∅'}</Code>
        </dd>
        <dt className="text-grey-600">{t('review.elements')}</dt>
        <dd className="tabular-nums">{group.element_count}</dd>
      </dl>
    </div>
  )
}

function OutcomeBadge({ outcome }: { outcome: MappingRule['outcome'] }) {
  const { t } = useTranslation()
  return (
    <span
      className="inline-flex rounded border border-ink px-2 py-0.5 text-sm font-semibold"
      data-testid="outcome-badge"
      data-outcome={outcome}
    >
      {t(`review.outcome.${outcome}`)}
    </span>
  )
}

function TargetView({ target }: { target: Target }) {
  const { t } = useTranslation()
  const { concept } = target
  const chain = describeChain(target.transforms)
  return (
    <div className="space-y-1 rounded border border-grey-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">
          <Code>{concept.label}</Code>
        </span>
        <span
          className={`rounded px-2 py-0.5 text-sm ${concept.is_extension ? 'border border-dashed border-ink' : 'bg-grey-100'}`}
          data-testid="standard-label"
        >
          {concept.is_extension ? t('review.notStandard') : t('review.standard')}
        </span>
        {concept.doc_url && (
          <a
            href={concept.doc_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sm underline underline-offset-4"
          >
            {t('review.docs')}
            <ExternalLink className="size-4" aria-hidden />
          </a>
        )}
      </div>
      {concept.definition && <p className="text-sm text-grey-700">{concept.definition}</p>}
      <p className="text-sm">
        <span className="text-grey-600">{t('review.chain')}: </span>
        {chain.length === 0 ? t('review.copyValue') : <Code>{chain.join(' › ')}</Code>}
      </p>
    </div>
  )
}

function Samples({ proposal }: { proposal: Proposal }) {
  const { t } = useTranslation()
  if (proposal.samples.length === 0) return null
  return (
    <div>
      <p className="mb-1 text-sm text-grey-600">{t('review.samples')}</p>
      <table className="w-full text-sm" data-testid="samples">
        <thead className="sr-only">
          <tr>
            <th>{t('review.before')}</th>
            <th>{t('review.after')}</th>
          </tr>
        </thead>
        <tbody>
          {proposal.samples.map((sample, index) => (
            <tr key={index} className="border-t border-grey-200 align-top">
              <td className="py-1 pe-2">
                <Code>{formatValue(sample.before)}</Code>
              </td>
              <td className="px-1 py-1 text-grey-600">
                <ArrowRight className="size-4 rtl:-scale-x-100" aria-label={t('review.after')} />
              </td>
              <td className="py-1">
                <ul>
                  {sample.after.map((after, i) => (
                    <li key={i}>
                      <Code>{after.label}</Code>{' '}
                      {after.error ? (
                        <span className="inline-flex items-center gap-1 text-brand">
                          <CircleX className="size-4" aria-hidden />
                          <Code>{after.error}</Code>
                        </span>
                      ) : (
                        <strong>
                          <Code>{formatValue(after.value)}</Code>
                        </strong>
                      )}
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ProposalBody({ proposal }: { proposal: Proposal }) {
  const { t } = useTranslation()
  const { rule } = proposal
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <OutcomeBadge outcome={rule.outcome} />
        <ConfidenceBar value={rule.confidence} />
        <span className="text-sm text-grey-600">{t(`review.proposedBy.${rule.proposed_by}`)}</span>
      </div>
      {rule.targets.length === 0 ? (
        <p className="text-sm text-grey-600">{t('review.noTarget')}</p>
      ) : (
        <div className="space-y-2">
          {rule.targets.map((target, i) => (
            <TargetView key={i} target={target} />
          ))}
        </div>
      )}
      <Samples proposal={proposal} />
      {rule.rationale && (
        <p className="text-sm">
          <span className="text-grey-600">{t('review.rationale')}: </span>
          {rule.rationale}
        </p>
      )}
    </div>
  )
}

function GroupCard({
  group,
  canDecide,
  onApproved,
  onEdit,
}: {
  group: ReviewGroup
  canDecide: boolean
  onApproved: (rule: MappingRule) => void
  onEdit: (proposal: Proposal) => void
}) {
  const { t } = useTranslation()
  const { programme } = useWorkspace()
  const approve = useApproveRule(programme.id)
  const reject = useRejectRule(programme.id)
  const primary = primaryProposal(group)
  const others = alternatives(group)
  const safety = isSafetyCritical(group)
  const busy = approve.isPending || reject.isPending

  return (
    <article
      className={`rounded-lg border p-5 ${safety ? 'border-brand border-s-4' : 'border-grey-200'}`}
      data-testid="review-group"
      data-group-key={group.key}
      data-safety-critical={safety}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="space-y-3">
          <SourceField group={group} />
          {safety && (
            <div className="space-y-1">
              <SafetyFlag />
              <p className="text-sm text-brand">{t('review.safetyHint')}</p>
            </div>
          )}
        </div>
        <div className="space-y-4">
          {primary && <ProposalBody proposal={primary} />}
          {canDecide && primary && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={buttonClass.primary}
                disabled={busy}
                data-testid="approve-button"
                onClick={() => approve.mutate(primary.rule.id, { onSuccess: onApproved })}
              >
                <Check className="size-4" aria-hidden />
                {t('review.approve')}
              </button>
              <button
                type="button"
                className={buttonClass.secondary}
                disabled={busy}
                onClick={() => onEdit(primary)}
                data-testid="edit-button"
              >
                <Pencil className="size-4" aria-hidden />
                {t('review.edit')}
              </button>
              <button
                type="button"
                className={buttonClass.secondary}
                disabled={busy}
                data-testid="reject-button"
                onClick={() => reject.mutate(primary.rule.id)}
              >
                <X className="size-4" aria-hidden />
                {t('review.reject')}
              </button>
            </div>
          )}
          {(approve.isError || reject.isError) && (
            <ErrorNote error={approve.error ?? reject.error} />
          )}
          {others.length > 0 && (
            <details className="rounded border border-grey-200 p-3" data-testid="alternatives">
              <summary className="cursor-pointer text-sm font-semibold">
                {t('review.alternatives')} ({others.length})
              </summary>
              <div className="mt-3 space-y-4">
                {others.map((proposal) => (
                  <div key={proposal.rule.id} className="space-y-2 border-t border-grey-200 pt-3">
                    <ProposalBody proposal={proposal} />
                    {canDecide && (
                      <button
                        type="button"
                        className={buttonClass.secondary}
                        disabled={busy}
                        data-testid="approve-alternative-button"
                        onClick={() => approve.mutate(proposal.rule.id, { onSuccess: onApproved })}
                      >
                        <Check className="size-4" aria-hidden />
                        {t('review.chooseAlternative')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
    </article>
  )
}

function DecidedRow({ group, rule }: { group: ReviewGroup; rule: MappingRule }) {
  const { t } = useTranslation()
  const { date } = useFormatters()
  return (
    <li
      className="flex flex-wrap items-center gap-3 px-4 py-3"
      data-testid="decided-row"
      data-group-key={group.key}
    >
      <Code>
        {group.source.source_pset}.{group.source.source_prop}
      </Code>
      <OutcomeBadge outcome={rule.outcome} />
      {rule.targets.map((target, i) => (
        <span key={i} className="text-sm">
          <Code>{target.concept.label}</Code>
        </span>
      ))}
      {rule.safety_critical && <SafetyFlag />}
      <span
        className="ms-auto inline-flex items-center gap-1 text-sm font-semibold"
        data-testid="approved-by"
      >
        <Check className="size-4" aria-hidden />
        {t('review.approvedBy', { name: rule.approved_by ?? '' })}
        <span className="font-normal text-grey-600">{date(rule.approved_at)}</span>
      </span>
    </li>
  )
}
