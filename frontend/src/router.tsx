import { createBrowserRouter } from 'react-router'
import { AppShell, HomeRedirect } from './components/AppShell'
import { LibraryScreen } from './screens/Library'
import { ModelScreen } from './screens/Model'
import { ReviewScreen } from './screens/Review'
import { RulesScreen } from './screens/Rules'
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
    ],
  },
  { path: '*', Component: HomeRedirect },
])
