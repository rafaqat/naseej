import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdminProgrammes, useSaveProgramme } from '../../api/queries'
import type { Programme } from '../../api/types'
import { FormActions, Modal } from '../../components/Dialog'
import { Code, EmptyState, ErrorNote, Loading } from '../../components/ui'
import { AdminTable, EditButton, PanelHeader, TextField } from './parts'

type Editing = { programme: Programme | null } | null

export function ProgrammesPanel() {
  const { t } = useTranslation()
  const programmes = useAdminProgrammes()
  const [editing, setEditing] = useState<Editing>(null)

  return (
    <section data-testid="admin-programmes">
      <PanelHeader
        title={t('admin.tabs.programmes')}
        newLabel={t('admin.programmes.new')}
        onNew={() => setEditing({ programme: null })}
      />
      {programmes.isPending ? (
        <Loading />
      ) : programmes.isError ? (
        <ErrorNote error={programmes.error} />
      ) : programmes.data.length === 0 ? (
        <EmptyState title={t('admin.programmes.empty')} />
      ) : (
        <AdminTable
          headers={[
            t('admin.programmes.name'),
            t('admin.programmes.code'),
            t('admin.programmes.description'),
          ]}
        >
          {programmes.data.map((programme) => (
            <tr
              key={programme.id}
              className="border-t border-grey-200 align-top"
              data-testid="admin-row"
              data-name={programme.name}
            >
              <td className="px-3 py-2 font-semibold">{programme.name}</td>
              <td className="px-3 py-2">
                <Code>{programme.code}</Code>
              </td>
              <td className="px-3 py-2 text-grey-700">{programme.description}</td>
              <td className="px-3 py-2 text-end">
                <EditButton label={programme.name} onClick={() => setEditing({ programme })} />
              </td>
            </tr>
          ))}
        </AdminTable>
      )}
      {editing && <ProgrammeForm programme={editing.programme} onClose={() => setEditing(null)} />}
    </section>
  )
}

function ProgrammeForm({
  programme,
  onClose,
}: {
  programme: Programme | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const save = useSaveProgramme()
  const [name, setName] = useState(programme?.name ?? '')
  const [description, setDescription] = useState(programme?.description ?? '')
  const [code, setCode] = useState(programme?.code ?? '')

  function submit(event: FormEvent) {
    event.preventDefault()
    save.mutate(
      { id: programme?.id, input: { name: name.trim(), description, code: code.trim() } },
      { onSuccess: onClose },
    )
  }

  return (
    <Modal
      title={programme ? t('admin.programmes.editTitle') : t('admin.programmes.createTitle')}
      onClose={onClose}
      onSubmit={submit}
      testId="admin-dialog"
    >
      <TextField
        label={t('admin.programmes.name')}
        value={name}
        onChange={setName}
        testId="field-name"
      />
      <TextField
        label={t('admin.programmes.code')}
        hint={t('admin.programmes.codeHint')}
        value={code}
        onChange={setCode}
        dir="ltr"
        testId="field-code"
      />
      <TextField
        label={t('admin.programmes.description')}
        value={description}
        onChange={setDescription}
        required={false}
        multiline
        testId="field-description"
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
