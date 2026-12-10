import { createBrowserRouter, Navigate } from 'react-router'
import { AppShell, HomeRedirect } from './components/AppShell'
import { LibraryScreen } from './screens/Library'
import { ModelScreen } from './screens/Model'
import { ReviewScreen } from './screens/Review'
import { RulesScreen } from './screens/Rules'
import { AdminScreen } from './screens/admin/AdminScreen'
import { CompaniesPanel } from './screens/admin/CompaniesPanel'
import { ProgrammesPanel } from './screens/admin/ProgrammesPanel'
import { UsersPanel } from './screens/admin/UsersPanel'
import { ScorecardsScreen } from './screens/Scorecards'
import { SignInScreen } from './screens/SignIn'
import { UploadsScreen } from './screens/Uploads'

export const router = createBrowserRouter([
  { path: '/sign-in', Component: SignInScreen },
  {
    Component: AppShell,
    children: [
      { path: '/uploads', Component: UploadsScreen },
      { path: '/uploads/:id/model', Component: ModelScreen },
      { path: '/review', Component: ReviewScreen },
      { path: '/scorecards', Component: ScorecardsScreen },
      { path: '/library', Component: LibraryScreen },
      { path: '/rules', Component: RulesScreen },
      {
        path: '/admin',
        Component: AdminScreen,
        children: [
          { index: true, element: <Navigate to="users" replace /> },
          { path: 'users', Component: UsersPanel },
          { path: 'companies', Component: CompaniesPanel },
          { path: 'programmes', Component: ProgrammesPanel },
        ],
      },
    ],
  },
  { path: '*', Component: HomeRedirect },
])
