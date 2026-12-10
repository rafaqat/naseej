import { createContext, use } from 'react'
import type { Programme, User } from './api/types'
import { ROLE_ACCESS } from './domain/roles'

type Workspace = { user: User; programme: Programme }

export const WorkspaceContext = createContext<Workspace | null>(null)

// Only rendered under AppShell, which provides the signed-in user and the programme.
export function useWorkspace() {
  const workspace = use(WorkspaceContext)
  if (!workspace) throw new Error('useWorkspace outside AppShell')
  return { ...workspace, access: ROLE_ACCESS[workspace.user.role] }
}
