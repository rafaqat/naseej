import { Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdminCompanies, useAdminUsers, useDeleteUser, useSaveUser } from '../../api/queries'
import type { Role, User } from '../../api/types'
import { ConfirmDialog, FormActions, Modal } from '../../components/Dialog'
import { EmptyState, ErrorNote, Loading, buttonClass } from '../../components/ui'
import { useWorkspace } from '../../session'
import { AdminTable, EditButton, PanelHeader, SelectField, TextField } from './parts'

const ROLES: Role[] = ['contractor', 'engineer', 'owner', 'admin']

type Editing =
  { kind: 'create' } | { kind: 'edit'; user: User } | { kind: 'delete'; user: User } | null

export function UsersPanel() {
  const { t } = useTranslation()
  const { user: me } = useWorkspace()
  const users = useAdminUsers()
  const [editing, setEditing] = useState<Editing>(null)
  const close = () => setEditing(null)

  return (
    <section data-testid="admin-users">
      <PanelHeader
        title={t('admin.tabs.users')}
        newLabel={t('admin.users.new')}
        onNew={() => setEditing({ kind: 'create' })}
      />
      {users.isPending ? (
        <Loading />
      ) : users.isError ? (
        <ErrorNote error={users.error} />
      ) : users.data.length === 0 ? (
        <EmptyState title={t('admin.users.empty')} />
      ) : (
        <AdminTable
          headers={[
            t('admin.users.name'),
            t('admin.users.email'),
            t('admin.users.role'),
            t('admin.users.company'),
          ]}
        >
          {users.data.map((user) => (
            <tr
              key={user.id}
              className="border-t border-grey-200"
              data-testid="admin-row"
              data-name={user.name}
            >
              <td className="px-3 py-2 font-semibold">
                {user.name}
                {user.id === me.id && (
                  <span className="ms-2 font-normal text-grey-600">({t('admin.users.you')})</span>
                )}
              </td>
              <td className="px-3 py-2">
                <bdi dir="ltr">{user.email}</bdi>
              </td>
              <td className="px-3 py-2">{t(`roles.${user.role}`)}</td>
              <td className="px-3 py-2">{user.company.name}</td>
              <td className="px-3 py-2 text-end whitespace-nowrap">
                <EditButton label={user.name} onClick={() => setEditing({ kind: 'edit', user })} />
                {user.id !== me.id && (
                  <button
                    type="button"
                    className={buttonClass.quiet}
                    onClick={() => setEditing({ kind: 'delete', user })}
                    aria-label={`${t('admin.users.delete')}: ${user.name}`}
                    data-testid="admin-delete"
                  >
                    <Trash2 className="size-4" aria-hidden />
                    {t('admin.users.delete')}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </AdminTable>
      )}
      {editing?.kind === 'create' && <UserForm user={null} onClose={close} />}
      {editing?.kind === 'edit' && <UserForm user={editing.user} onClose={close} />}
      {editing?.kind === 'delete' && <DeleteUser user={editing.user} onClose={close} />}
    </section>
  )
}

function DeleteUser({ user, onClose }: { user: User; onClose: () => void }) {
  const { t } = useTranslation()
  const remove = useDeleteUser()
  return (
    <ConfirmDialog
      title={t('admin.users.deleteTitle', { name: user.name })}
      body={t('admin.users.deleteBody', { email: user.email })}
      confirmLabel={t('admin.users.confirmDelete')}
      pendingLabel={t('admin.users.deleting')}
      pending={remove.isPending}
      error={remove.error}
      onConfirm={() => remove.mutate(user.id, { onSuccess: onClose })}
      onCancel={onClose}
    />
  )
}

function UserForm({ user, onClose }: { user: User | null; onClose: () => void }) {
  const { t } = useTranslation()
  const save = useSaveUser()
  const companies = useAdminCompanies()
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? 'contractor')
  const [companyId, setCompanyId] = useState(user?.company.id ?? '')
  const [password, setPassword] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const input = { name: name.trim(), email: email.trim(), role, company_id: companyId }
    save.mutate(
      user
        ? { id: user.id, input: password ? { ...input, password } : input }
        : { input: { ...input, password } },
      { onSuccess: onClose },
    )
  }

  return (
    <Modal
      title={user ? t('admin.users.editTitle') : t('admin.users.createTitle')}
      onClose={onClose}
      onSubmit={submit}
      testId="admin-dialog"
    >
      <TextField
        label={t('admin.users.name')}
        value={name}
        onChange={setName}
        testId="field-name"
      />
      <TextField
        label={t('admin.users.email')}
        type="email"
        dir="ltr"
        value={email}
        onChange={setEmail}
        testId="field-email"
      />
      <SelectField
        label={t('admin.users.role')}
        value={role}
        options={ROLES.map((value) => ({ value, label: t(`roles.${value}`) }))}
        onChange={setRole}
        testId="field-role"
      />
      {companies.isError ? (
        <ErrorNote error={companies.error} />
      ) : (
        <SelectField
          label={t('admin.users.company')}
          value={companyId}
          placeholder={t('admin.users.chooseCompany')}
          options={(companies.data ?? []).map((company) => ({
            value: company.id,
            label: company.name,
          }))}
          onChange={setCompanyId}
          testId="field-company"
        />
      )}
      <TextField
        label={t('admin.users.password')}
        hint={user ? t('admin.users.passwordEditHint') : t('admin.users.passwordHint')}
        type="password"
        dir="ltr"
        required={!user}
        value={password}
        onChange={setPassword}
        testId="field-password"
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
