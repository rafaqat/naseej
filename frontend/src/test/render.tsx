import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import type { Role, User } from '../api/types'
import { WorkspaceContext } from '../session'

export const PROGRAMME = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Demo Programme',
  description: '',
  code: 'DemoProgramme',
}

export function userWith(role: Role): User {
  return {
    id: '00000000-0000-4000-8000-000000000002',
    email: `${role}@naseej.test`,
    name: `Demo ${role}`,
    role,
    company: {
      id: '00000000-0000-4000-8000-000000000003',
      name: 'Al Bina Contracting',
      kind: 'contractor',
    },
  }
}

type Route = (request: Request) => unknown

// Stubs fetch with a router keyed by "METHOD /path"; returns the recorded requests.
export function stubApi(routes: Record<string, Route | unknown>) {
  const calls: { method: string; path: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const url = new URL(input.url)
      const key = `${input.method} ${url.pathname}`
      const text = input.method === 'GET' ? '' : await input.clone().text()
      calls.push({ method: input.method, path: url.pathname, body: text ? JSON.parse(text) : null })
      if (!(key in routes))
        return new Response(JSON.stringify({ error: { code: 'not_found', message: key } }), {
          status: 404,
        })
      const route = routes[key]
      const body = typeof route === 'function' ? (route as Route)(input) : route
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return calls
}

export function renderInWorkspace(ui: ReactNode, role: Role) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkspaceContext value={{ user: userWith(role), programme: PROGRAMME }}>
          {ui}
        </WorkspaceContext>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
