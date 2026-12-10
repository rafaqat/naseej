import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Company, Programme, Role, User } from '../../api/types'
import { AppShell } from '../../components/AppShell'
import { PROGRAMME, renderInWorkspace, reply, stubApi, userWith } from '../../test/render'
import { AdminScreen } from './AdminScreen'
import { CompaniesPanel } from './CompaniesPanel'
import { ProgrammesPanel } from './ProgrammesPanel'
import { UsersPanel } from './UsersPanel'

const AL_BINA: Company = { id: 'co-a', name: 'Al Bina Contracting', kind: 'contractor' }
const PMC: Company = { id: 'co-pmc', name: 'Programme PMC', kind: 'pmc' }
const ME = userWith('admin')
const ENGINEER: User = {
  id: 'user-eng',
  email: 'engineer@naseej.test',
  name: 'Demo engineer',
  role: 'engineer',
  company: PMC,
}

// The user list as the server keeps it, so a delete shows up on the next fetch.
function stubAdmin(routes: Record<string, unknown> = {}) {
  let users: User[] = [ME, ENGINEER]
  const calls = stubApi({
    'GET /api/v1/admin/users': () => ({ users }),
    'GET /api/v1/admin/companies': { companies: [AL_BINA, PMC] },
    'GET /api/v1/admin/programmes': { programmes: [PROGRAMME] },
    'POST /api/v1/admin/users': reply(201, { ...ENGINEER, id: 'user-new' }),
    'PATCH /api/v1/admin/users/user-eng': ENGINEER,
    'DELETE /api/v1/admin/users/user-eng': () => {
      users = users.filter((u) => u.id !== ENGINEER.id)
      return reply(204)
    },
    'POST /api/v1/admin/companies': reply(201, { ...AL_BINA, id: 'co-new' }),
    'PATCH /api/v1/admin/programmes/00000000-0000-4000-8000-000000000001': PROGRAMME,
    ...routes,
  })
  return { calls, user: userEvent.setup() }
}

const rowNamed = async (name: string) =>
  (await screen.findAllByTestId('admin-row')).find((row) => row.dataset.name === name)!

const mutations = (calls: ReturnType<typeof stubApi>) =>
  calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.path, c.body])

afterEach(() => vi.unstubAllGlobals())

describe('admin navigation', () => {
  function renderShell(role: Role) {
    stubApi({
      'GET /api/v1/session': { user: userWith(role) },
      'GET /api/v1/programmes': { programmes: [PROGRAMME] },
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route Component={AppShell}>
              <Route path="/admin" Component={AdminScreen} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  }

  it('shows the admin screens in the nav for admins only', async () => {
    renderShell('admin')
    expect((await screen.findByTestId('nav-admin')).textContent).toBe('Admin')
    expect((await screen.findByTestId('admin-tab-users')).textContent).toBe('Users')
  })

  it('hides the admin nav and screens from owners', async () => {
    renderShell('owner')
    expect(
      await screen.findByText('Only admins manage programmes, companies and users.'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('nav-rules')).toBeInTheDocument()
    expect(screen.queryByTestId('nav-admin')).toBeNull()
    expect(screen.queryByTestId('admin-tab-users')).toBeNull()
  })
})

describe('UsersPanel', () => {
  it('creates a user with a company and a role', async () => {
    const { calls, user } = stubAdmin()
    renderInWorkspace(<UsersPanel />, 'admin')
    await user.click(await screen.findByTestId('admin-new'))
    const dialog = screen.getByTestId('admin-dialog')
    await user.type(within(dialog).getByTestId('field-name'), 'Sara Al Harbi')
    await user.type(within(dialog).getByTestId('field-email'), 'sara@albina.test')
    await user.selectOptions(within(dialog).getByTestId('field-role'), 'contractor')
    await user.selectOptions(
      within(dialog).getByTestId('field-company'),
      await within(dialog).findByRole('option', { name: 'Al Bina Contracting' }),
    )
    await user.type(within(dialog).getByTestId('field-password'), 'woven-strong-1')
    await user.click(within(dialog).getByTestId('dialog-save'))

    await waitFor(() => expect(screen.queryByTestId('admin-dialog')).toBeNull())
    expect(mutations(calls)).toEqual([
      [
        'POST',
        '/api/v1/admin/users',
        {
          name: 'Sara Al Harbi',
          email: 'sara@albina.test',
          role: 'contractor',
          company_id: 'co-a',
          password: 'woven-strong-1',
        },
      ],
    ])
  })

  it('edits a user and keeps the password when the field is empty', async () => {
    const { calls, user } = stubAdmin()
    renderInWorkspace(<UsersPanel />, 'admin')
    await user.click(within(await rowNamed('Demo engineer')).getByTestId('admin-edit'))
    const dialog = screen.getByTestId('admin-dialog')
    expect(within(dialog).getByTestId('field-email')).toHaveValue('engineer@naseej.test')
    await user.selectOptions(within(dialog).getByTestId('field-role'), 'owner')
    await user.click(within(dialog).getByTestId('dialog-save'))

    await waitFor(() =>
      expect(mutations(calls)).toEqual([
        [
          'PATCH',
          '/api/v1/admin/users/user-eng',
          {
            name: 'Demo engineer',
            email: 'engineer@naseej.test',
            role: 'owner',
            company_id: 'co-pmc',
          },
        ],
      ]),
    )
  })

  it('deletes a user only after the in-app confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const { calls, user } = stubAdmin()
    renderInWorkspace(<UsersPanel />, 'admin')
    expect(within(await rowNamed(ME.name)).queryByTestId('admin-delete')).toBeNull()
    expect(within(await rowNamed(ME.name)).getByText('(You)')).toBeInTheDocument()

    await user.click(within(await rowNamed('Demo engineer')).getByTestId('admin-delete'))
    const dialog = screen.getByTestId('confirm-dialog')
    expect(within(dialog).getByRole('heading').textContent).toBe('Delete Demo engineer?')
    expect(mutations(calls)).toEqual([])
    await user.click(within(dialog).getByTestId('confirm-button'))

    await waitFor(() =>
      expect(screen.getAllByTestId('admin-row').map((row) => row.dataset.name)).toEqual([ME.name]),
    )
    expect(mutations(calls)).toEqual([['DELETE', '/api/v1/admin/users/user-eng', null]])
    expect(confirm).not.toHaveBeenCalled()
  })

  it('keeps the confirmation open and shows why a delete failed', async () => {
    const { user } = stubAdmin({
      'DELETE /api/v1/admin/users/user-eng': reply(422, {
        error: { code: 'INVALID', message: 'This user cannot be deleted.' },
      }),
    })
    renderInWorkspace(<UsersPanel />, 'admin')
    await user.click(within(await rowNamed('Demo engineer')).getByTestId('admin-delete'))
    await user.click(screen.getByTestId('confirm-button'))

    const dialog = screen.getByTestId('confirm-dialog')
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Something went wrong: This user cannot be deleted.',
    )
  })
})

describe('CompaniesPanel', () => {
  it('creates a company of the chosen kind', async () => {
    const { calls, user } = stubAdmin()
    renderInWorkspace(<CompaniesPanel />, 'admin')
    expect((await rowNamed('Programme PMC')).textContent).toContain('Project management consultant')
    await user.click(screen.getByTestId('admin-new'))
    const dialog = screen.getByTestId('admin-dialog')
    await user.type(within(dialog).getByTestId('field-name'), 'Red Sea Builders')
    await user.selectOptions(within(dialog).getByTestId('field-kind'), 'owner')
    await user.click(within(dialog).getByTestId('dialog-save'))

    await waitFor(() =>
      expect(mutations(calls)).toEqual([
        ['POST', '/api/v1/admin/companies', { name: 'Red Sea Builders', kind: 'owner' }],
      ]),
    )
  })
})

describe('ProgrammesPanel', () => {
  it('edits a programme and shows a server validation message', async () => {
    const programme: Programme = PROGRAMME
    const { calls, user } = stubAdmin({
      [`PATCH /api/v1/admin/programmes/${programme.id}`]: reply(422, {
        error: { code: 'INVALID', message: 'Code is invalid' },
      }),
    })
    renderInWorkspace(<ProgrammesPanel />, 'admin')
    await user.click(within(await rowNamed(programme.name)).getByTestId('admin-edit'))
    const dialog = screen.getByTestId('admin-dialog')
    await user.clear(within(dialog).getByTestId('field-code'))
    await user.type(within(dialog).getByTestId('field-code'), '1Demo')
    await user.click(within(dialog).getByTestId('dialog-save'))

    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Something went wrong: Code is invalid',
    )
    expect(mutations(calls)).toEqual([
      [
        'PATCH',
        `/api/v1/admin/programmes/${programme.id}`,
        { name: 'Demo Programme', description: '', code: '1Demo' },
      ],
    ])
  })
})
