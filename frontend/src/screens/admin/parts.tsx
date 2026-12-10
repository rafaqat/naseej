import { Pencil, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { buttonClass, fieldClass } from '../../components/ui'

export function PanelHeader({
  title,
  newLabel,
  onNew,
}: {
  title: string
  newLabel: string
  onNew: () => void
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">{title}</h2>
      <button type="button" className={buttonClass.primary} onClick={onNew} data-testid="admin-new">
        <Plus className="size-4" aria-hidden />
        {newLabel}
      </button>
    </div>
  )
}

export function AdminTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-grey-200">
      <table className="w-full text-sm">
        <thead className="bg-grey-100">
          <tr>
            {headers.map((header) => (
              <th key={header} className="px-3 py-2 text-start font-semibold">
                {header}
              </th>
            ))}
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className={buttonClass.quiet}
      onClick={onClick}
      aria-label={`${t('admin.edit')}: ${label}`}
      data-testid="admin-edit"
    >
      <Pencil className="size-4" aria-hidden />
      {t('admin.edit')}
    </button>
  )
}

export function TextField({
  label,
  hint,
  value,
  onChange,
  type = 'text',
  testId,
  dir,
  required = true,
  multiline = false,
}: {
  label: string
  hint?: string
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'email' | 'password'
  testId?: string
  dir?: 'ltr'
  required?: boolean
  multiline?: boolean
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      {multiline ? (
        <textarea
          className={fieldClass}
          rows={3}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          data-testid={testId}
        />
      ) : (
        <input
          className={fieldClass}
          type={type}
          dir={dir}
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          data-testid={testId}
        />
      )}
      {hint && <span className="mt-1 block text-sm text-grey-600">{hint}</span>}
    </label>
  )
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder,
  testId,
}: {
  label: string
  value: T | ''
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  placeholder?: string
  testId?: string
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      <select
        className={fieldClass}
        value={value}
        required
        onChange={(e) => onChange(e.target.value as T)}
        data-testid={testId}
      >
        {placeholder !== undefined && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}
