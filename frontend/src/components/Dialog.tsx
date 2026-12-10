import { X } from 'lucide-react'
import { useEffect, useEffectEvent, useId, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorNote, buttonClass } from './ui'

export function Modal({
  title,
  onClose,
  onSubmit,
  testId,
  children,
}: {
  title: string
  onClose: () => void
  onSubmit?: (event: FormEvent) => void
  testId?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const titleId = useId()

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose()
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])

  const Panel = onSubmit ? 'form' : 'div'
  return (
    <div className="fixed inset-0 z-20 flex items-start justify-center overflow-y-auto bg-black/50 p-6">
      <Panel
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={onSubmit}
        className="w-full max-w-lg space-y-4 rounded-lg bg-white p-6"
        data-testid={testId}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl font-bold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className={buttonClass.quiet}
            aria-label={t('common.close')}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {children}
      </Panel>
    </div>
  )
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  pendingLabel,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  title: string
  body: string
  confirmLabel: string
  pendingLabel: string
  pending: boolean
  error: unknown
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  return (
    <Modal title={title} onClose={onCancel} testId="confirm-dialog">
      <p>{body}</p>
      {error != null && <ErrorNote error={error} />}
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass.secondary} onClick={onCancel} autoFocus>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          className={buttonClass.primary}
          disabled={pending}
          onClick={onConfirm}
          data-testid="confirm-button"
        >
          {pending ? pendingLabel : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

export function FormActions({
  pending,
  saveLabel,
  pendingLabel,
  onCancel,
}: {
  pending: boolean
  saveLabel: string
  pendingLabel: string
  onCancel: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex justify-end gap-2">
      <button type="button" className={buttonClass.secondary} onClick={onCancel}>
        {t('common.cancel')}
      </button>
      <button
        type="submit"
        className={buttonClass.primary}
        disabled={pending}
        data-testid="dialog-save"
      >
        {pending ? pendingLabel : saveLabel}
      </button>
    </div>
  )
}
