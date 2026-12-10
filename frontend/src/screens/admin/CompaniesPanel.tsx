import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdminCompanies, useSaveCompany } from '../../api/queries'
import type { Company } from '../../api/types'
import { FormActions, Modal } from '../../components/Dialog'
import { EmptyState, ErrorNote, Loading } from '../../components/ui'
import { AdminTable, EditButton, PanelHeader, SelectField, TextField } from './parts'

type Kind = Company['kind']
const KINDS: Kind[] = ['contractor', 'pmc', 'owner']

type Editing = { company: Company | null } | null

export function CompaniesPanel() {
  const { t } = useTranslation()
  const companies = useAdminCompanies()
  const [editing, setEditing] = useState<Editing>(null)

  return (
    <section data-testid="admin-companies">
      <PanelHeader
        title={t('admin.tabs.companies')}
        newLabel={t('admin.companies.new')}
        onNew={() => setEditing({ company: null })}
      />
      {companies.isPending ? (
        <Loading />
      ) : companies.isError ? (
        <ErrorNote error={companies.error} />
      ) : companies.data.length === 0 ? (
        <EmptyState title={t('admin.companies.empty')} />
      ) : (
        <AdminTable headers={[t('admin.companies.name'), t('admin.companies.kind')]}>
          {companies.data.map((company) => (
            <tr
              key={company.id}
              className="border-t border-grey-200"
              data-testid="admin-row"
              data-name={company.name}
            >
              <td className="px-3 py-2 font-semibold">{company.name}</td>
              <td className="px-3 py-2">{t(`admin.companies.kinds.${company.kind}`)}</td>
              <td className="px-3 py-2 text-end">
                <EditButton label={company.name} onClick={() => setEditing({ company })} />
              </td>
            </tr>
          ))}
        </AdminTable>
      )}
      {editing && <CompanyForm company={editing.company} onClose={() => setEditing(null)} />}
    </section>
  )
}

function CompanyForm({ company, onClose }: { company: Company | null; onClose: () => void }) {
  const { t } = useTranslation()
  const save = useSaveCompany()
  const [name, setName] = useState(company?.name ?? '')
  const [kind, setKind] = useState<Kind>(company?.kind ?? 'contractor')

  function submit(event: FormEvent) {
    event.preventDefault()
    save.mutate({ id: company?.id, input: { name: name.trim(), kind } }, { onSuccess: onClose })
  }

  return (
    <Modal
      title={company ? t('admin.companies.editTitle') : t('admin.companies.createTitle')}
      onClose={onClose}
      onSubmit={submit}
      testId="admin-dialog"
    >
      <TextField
        label={t('admin.companies.name')}
        value={name}
        onChange={setName}
        testId="field-name"
      />
      <SelectField
        label={t('admin.companies.kind')}
        value={kind}
        options={KINDS.map((value) => ({ value, label: t(`admin.companies.kinds.${value}`) }))}
        onChange={setKind}
        testId="field-kind"
      />
      {save.isError && <ErrorNote error={save.error} />}
      <FormActions
        pending={save.isPending}
        saveLabel={t('admin.save')}
        pendingLabel={t('admin.saving')}
        onCancel={onClose}
      />
    </Modal>
  )
}
