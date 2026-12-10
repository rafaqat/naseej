import { CircleCheck, CircleX, LoaderCircle, ShieldAlert, Wrench } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import type { ElementSummary } from '../api/types'

export function Code({ children }: { children: ReactNode }) {
  return (
    <bdi dir="ltr" className="font-mono text-sm break-all">
      {children}
    </bdi>
  )
}

export function PageHeader({
  title,
  intro,
  actions,
}: {
  title: string
  intro?: string
  actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        <h1 className="text-2xl font-bold">{title}</h1>
        {intro && <p className="mt-1 text-grey-600">{intro}</p>}
      </div>
      {actions}
    </div>
  )
}

export function Loading() {
  const { t } = useTranslation()
  return (
    <p className="flex items-center gap-2 text-grey-600" role="status">
      <LoaderCircle className="size-4 animate-spin" aria-hidden />
      {t('common.loading')}
    </p>
  )
}

export function ErrorNote({ error }: { error: unknown }) {
  const { t } = useTranslation()
  const message = error instanceof Error ? error.message : String(error)
  const details = error instanceof ApiError ? error.details : []
  return (
    <div role="alert" className="text-brand">
      <p className="flex items-center gap-2">
        <CircleX className="size-4 shrink-0" aria-hidden />
        {t('common.error', { message })}
      </p>
      {details.length > 0 && (
        <ul className="mt-1 list-disc ps-10" aria-label={t('common.details')}>
          {details.map((detail, i) => (
            <li key={i}>{detail}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="overflow-hidden rounded-lg bg-ink text-white" data-testid="empty-state">
      <div className="band h-6" aria-hidden />
      <div className="px-6 py-10 text-center">
        <p className="text-lg font-semibold">{title}</p>
        {hint && <p className="mt-1 text-grey-300">{hint}</p>}
      </div>
    </div>
  )
}

export function SafetyFlag() {
  const { t } = useTranslation()
  return (
    <span
      className="inline-flex items-center gap-1 rounded border border-brand px-2 py-0.5 text-sm font-semibold text-brand"
      title={t('review.safetyHint')}
      data-testid="safety-flag"
    >
      <ShieldAlert className="size-4" aria-hidden />
      {t('review.safetyCritical')}
    </span>
  )
}

const STATUS_STYLE: Record<ElementSummary['status'], { className: string; Icon: typeof Wrench }> = {
  failing: { className: 'border-brand text-brand', Icon: CircleX },
  repaired: { className: 'border-ink text-ink', Icon: Wrench },
  passing: { className: 'border-grey-300 text-grey-600', Icon: CircleCheck },
}

export function ElementStatusTag({ status }: { status: ElementSummary['status'] }) {
  const { t } = useTranslation()
  const { className, Icon } = STATUS_STYLE[status]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-sm ${className}`}
    >
      <Icon className="size-4" aria-hidden />
      {t(`model.status.${status}`)}
    </span>
  )
}

export function PassFail({ passed }: { passed: boolean }) {
  const { t } = useTranslation()
  return passed ? (
    <span className="inline-flex items-center gap-1 text-ink">
      <CircleCheck className="size-4" aria-hidden />
      {t('model.result.passed')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 font-semibold text-brand">
      <CircleX className="size-4" aria-hidden />
      {t('model.result.failed')}
    </span>
  )
}

export function ConfidenceBar({ value }: { value: number }) {
  const { t, i18n } = useTranslation()
  const percent = Math.round(value * 100)
  const label = new Intl.NumberFormat(i18n.language, { style: 'percent' }).format(value)
  return (
    <div className="flex items-center gap-2" data-testid="confidence">
      <span className="text-sm text-grey-600">{t('review.confidence')}</span>
      <div
        className="h-2 w-28 overflow-hidden rounded-full bg-grey-200"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={t('review.confidence')}
      >
        <div className="h-full bg-ink" style={{ inlineSize: `${percent}%` }} />
      </div>
      <span className="text-sm font-semibold tabular-nums">{label}</span>
    </div>
  )
}

export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '∅'
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}

export function useFormatters() {
  const { i18n } = useTranslation()
  return {
    percent: (value: number | null | undefined) =>
      value === null || value === undefined
        ? null
        : new Intl.NumberFormat(i18n.language, {
            style: 'percent',
            maximumFractionDigits: 0,
          }).format(value),
    date: (iso: string | null | undefined) =>
      iso
        ? new Intl.DateTimeFormat(i18n.language, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(new Date(iso))
        : '',
  }
}

export const fieldClass =
  'w-full rounded border border-grey-300 px-3 py-2 text-base focus:border-ink focus:outline-none'

export const buttonClass = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-grey-300 disabled:text-grey-700',
  secondary:
    'inline-flex items-center justify-center gap-2 rounded border border-ink px-3 py-1.5 text-sm font-semibold text-ink hover:bg-grey-100 disabled:cursor-not-allowed disabled:border-grey-300 disabled:text-grey-600',
  quiet:
    'inline-flex items-center justify-center gap-2 rounded px-3 py-1.5 text-sm text-ink underline-offset-4 hover:underline disabled:text-grey-600',
}
