import { Plus, Search, Trash2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useConcepts, useUpdateRule } from '../api/queries'
import type { Concept, Outcome, Proposal, ReviewGroup, Transform, TargetInput } from '../api/types'
import { Code, ErrorNote, buttonClass } from '../components/ui'
import { TRANSFORM_ARGS, TRANSFORM_NAMES } from '../domain/transforms'

const OUTCOMES: Outcome[] = ['property', 'classify', 'transform', 'extension', 'keep', 'no_match']

type StepDraft = { name: Transform['name']; args: Record<string, string> }
type TargetDraft = { concept: Concept | null; extensionName: string; steps: StepDraft[] }

function toDraft(proposal: Proposal): TargetDraft[] {
  return proposal.rule.targets.map((target) => ({
    concept: target.concept,
    extensionName: '',
    steps: target.transforms.map((transform) => ({
      name: transform.name,
      args: Object.fromEntries(
        Object.entries(transform.args).map(([key, value]) => [
          key,
          typeof value === 'string' ? value : JSON.stringify(value),
        ]),
      ),
    })),
  }))
}

class DraftError extends Error {}

function parseStep(step: StepDraft): Transform {
  const args: Record<string, unknown> = {}
  for (const { name, kind } of TRANSFORM_ARGS[step.name]) {
    const raw = step.args[name]?.trim() ?? ''
    if (raw === '') continue
    if (kind === 'number') args[name] = Number(raw)
    else if (kind === 'json') {
      try {
        args[name] = JSON.parse(raw)
      } catch {
        throw new DraftError(name)
      }
    } else args[name] = raw
  }
  return { name: step.name, args }
}

function toTargetInput(draft: TargetDraft): TargetInput | null {
  const transforms = draft.steps.map(parseStep)
  if (draft.concept) return { concept_id: draft.concept.id, transforms }
  if (draft.extensionName.trim()) return { extension_name: draft.extensionName.trim(), transforms }
  return null
}

const fieldClass =
  'rounded border border-grey-300 px-2 py-1 text-sm focus:border-ink focus:outline-none'

export function EditRuleDialog({
  programmeId,
  group,
  proposal,
  onClose,
}: {
  programmeId: string
  group: ReviewGroup
  proposal: Proposal
  onClose: () => void
}) {
  const { t } = useTranslation()
  const update = useUpdateRule(programmeId)
  const [outcome, setOutcome] = useState<Outcome>(proposal.rule.outcome)
  const [targets, setTargets] = useState<TargetDraft[]>(() => toDraft(proposal))
  const [problem, setProblem] = useState<string | null>(null)

  const setTarget = (index: number, change: Partial<TargetDraft>) =>
    setTargets((list) => list.map((target, i) => (i === index ? { ...target, ...change } : target)))

  function submit(event: FormEvent) {
    event.preventDefault()
    let inputs: TargetInput[]
    try {
      const parsed = targets.map(toTargetInput)
      if (parsed.some((target) => target === null)) {
        setProblem(t('edit.needsTarget'))
        return
      }
      inputs = parsed as TargetInput[]
    } catch (error) {
      if (error instanceof DraftError) {
        setProblem(t('edit.invalidJson', { name: error.message }))
        return
      }
      throw error
    }
    setProblem(null)
    update.mutate({ id: proposal.rule.id, outcome, targets: inputs }, { onSuccess: onClose })
  }

  return (
    <div className="fixed inset-0 z-20 flex items-start justify-center overflow-y-auto bg-black/50 p-6">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-rule-title"
        onSubmit={submit}
        className="w-full max-w-3xl space-y-5 rounded-lg bg-white p-6"
        data-testid="edit-dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="edit-rule-title" className="text-xl font-bold">
              {t('edit.title')}
            </h2>
            <Code>
              {group.source.source_pset}.{group.source.source_prop}
            </Code>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={buttonClass.quiet}
            aria-label={t('common.close')}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{t('edit.outcome')}</span>
          <select
            className={fieldClass}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as Outcome)}
          >
            {OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {t(`review.outcome.${o}`)}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold">{t('edit.targets')}</legend>
          {targets.map((target, index) => (
            <div
              key={index}
              className="space-y-3 rounded border border-grey-200 p-4"
              data-testid="edit-target"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm">
                  {target.concept ? (
                    t('edit.chosen', { label: target.concept.label })
                  ) : target.extensionName ? (
                    t('edit.chosen', { label: target.extensionName })
                  ) : (
                    <span className="text-grey-600">{t('review.noTarget')}</span>
                  )}
                </span>
                <button
                  type="button"
                  className={buttonClass.quiet}
                  onClick={() => setTargets((list) => list.filter((_, i) => i !== index))}
                >
                  <Trash2 className="size-4" aria-hidden />
                  {t('edit.removeTarget')}
                </button>
              </div>
              <ConceptPicker
                programmeId={programmeId}
                onPick={(concept) => setTarget(index, { concept, extensionName: '' })}
              />
              <label className="block">
                <span className="mb-1 block text-sm text-grey-600">{t('edit.extension')}</span>
                <input
                  className={`${fieldClass} w-full`}
                  dir="ltr"
                  placeholder={t('edit.extensionName')}
                  value={target.extensionName}
                  onChange={(e) =>
                    setTarget(index, { extensionName: e.target.value, concept: null })
                  }
                />
              </label>
              <StepsEditor steps={target.steps} onChange={(steps) => setTarget(index, { steps })} />
            </div>
          ))}
          <button
            type="button"
            className={buttonClass.secondary}
            onClick={() =>
              setTargets((list) => [...list, { concept: null, extensionName: '', steps: [] }])
            }
          >
            <Plus className="size-4" aria-hidden />
            {t('edit.addTarget')}
          </button>
        </fieldset>

        {problem && (
          <p role="alert" className="text-brand">
            {problem}
          </p>
        )}
        {update.isError && <ErrorNote error={update.error} />}
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonClass.secondary} onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className={buttonClass.primary}
            disabled={update.isPending}
            data-testid="save-edit"
          >
            {update.isPending ? t('edit.saving') : t('edit.save')}
          </button>
        </div>
      </form>
    </div>
  )
}

function ConceptPicker({
  programmeId,
  onPick,
}: {
  programmeId: string
  onPick: (concept: Concept) => void
}) {
  const { t } = useTranslation()
  const [q, setQ] = useState('')
  const concepts = useConcepts(q, programmeId)
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2">
        <Search className="size-4 text-grey-600" aria-hidden />
        <span className="sr-only">{t('edit.search')}</span>
        <input
          className={`${fieldClass} w-full`}
          type="search"
          dir="ltr"
          placeholder={t('edit.searchPlaceholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-testid="concept-search"
        />
      </label>
      {concepts.data && q.trim().length >= 2 && (
        <ul className="max-h-48 overflow-y-auto rounded border border-grey-200">
          {concepts.data.length === 0 && (
            <li className="px-3 py-2 text-sm text-grey-600">{t('edit.noResults')}</li>
          )}
          {concepts.data.map((concept) => (
            <li key={concept.id}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-start text-sm hover:bg-grey-100"
                onClick={() => {
                  onPick(concept)
                  setQ('')
                }}
              >
                <Code>{concept.label}</Code>{' '}
                <span className="text-grey-600">
                  {concept.is_extension ? t('review.notStandard') : t('review.standard')}
                </span>
                {concept.definition && (
                  <span className="block text-grey-600">{concept.definition}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function StepsEditor({
  steps,
  onChange,
}: {
  steps: StepDraft[]
  onChange: (steps: StepDraft[]) => void
}) {
  const { t } = useTranslation()
  const setStep = (index: number, step: StepDraft) =>
    onChange(steps.map((s, i) => (i === index ? step : s)))
  return (
    <div className="space-y-2">
      <p className="text-sm text-grey-600">{t('edit.transforms')}</p>
      <ol className="space-y-2">
        {steps.map((step, index) => (
          <li key={index} className="flex flex-wrap items-start gap-2" dir="ltr">
            <select
              className={fieldClass}
              aria-label={t('review.chain')}
              value={step.name}
              onChange={(e) =>
                setStep(index, { name: e.target.value as Transform['name'], args: {} })
              }
            >
              {TRANSFORM_NAMES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            {TRANSFORM_ARGS[step.name].map((arg) =>
              arg.kind === 'json' ? (
                <textarea
                  key={arg.name}
                  className={`${fieldClass} min-w-64 font-mono`}
                  rows={2}
                  placeholder={arg.name}
                  aria-label={arg.name}
                  value={step.args[arg.name] ?? ''}
                  onChange={(e) =>
                    setStep(index, { ...step, args: { ...step.args, [arg.name]: e.target.value } })
                  }
                />
              ) : (
                <input
                  key={arg.name}
                  className={`${fieldClass} font-mono`}
                  type={arg.kind === 'number' ? 'number' : 'text'}
                  placeholder={arg.name}
                  aria-label={arg.name}
                  value={step.args[arg.name] ?? ''}
                  onChange={(e) =>
                    setStep(index, { ...step, args: { ...step.args, [arg.name]: e.target.value } })
                  }
                />
              ),
            )}
            <button
              type="button"
              className={buttonClass.quiet}
              aria-label={t('edit.removeStep')}
              onClick={() => onChange(steps.filter((_, i) => i !== index))}
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className={buttonClass.quiet}
        onClick={() => onChange([...steps, { name: 'trim', args: {} }])}
      >
        <Plus className="size-4" aria-hidden />
        {t('edit.addStep')}
      </button>
    </div>
  )
}
