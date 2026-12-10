import { LogOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router'
import { useProgrammes, useSession, useSignOut } from '../api/queries'
import { ROLE_ACCESS, SCREEN_PATH } from '../domain/roles'
import { WorkspaceContext } from '../session'
import { LanguageSwitch } from './LanguageSwitch'
import { EmptyState, ErrorNote, Loading } from './ui'
import { Wordmark } from './Wordmark'

export function AppShell() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const session = useSession()
  const user = session.data ?? null
  const programmes = useProgrammes(user !== null)
  const signOut = useSignOut()

  if (session.isPending) return <Loading />
  if (session.isError) return <ErrorNote error={session.error} />
  if (!user) return <Navigate to="/sign-in" replace />

  const access = ROLE_ACCESS[user.role]
  const programme = programmes.data?.[0]

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-grey-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-6 py-3">
          <Wordmark />
          <nav aria-label={t('header.nav')} className="flex flex-wrap gap-1">
            {access.screens.map((screen) => (
              <NavLink
                key={screen}
                to={SCREEN_PATH[screen]}
                data-testid={`nav-${screen}`}
                className={({ isActive }) =>
                  `rounded px-3 py-1.5 text-sm font-semibold ${
                    isActive ? 'bg-ink text-white' : 'text-ink hover:bg-grey-100'
                  }`
                }
              >
                {t(`header.${screen}`)}
              </NavLink>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-4">
            <span className="text-sm text-grey-600" data-testid="current-user">
              {t('header.signedInAs', {
                name: user.name,
                role: t(`roles.${user.role}`),
                company: user.company.name,
              })}
            </span>
            <LanguageSwitch />
            <button
              type="button"
              data-testid="sign-out"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-sm hover:bg-grey-100"
              onClick={() =>
                signOut.mutate(undefined, { onSettled: () => void navigate('/sign-in') })
              }
            >
              <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />
              {t('header.signOut')}
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">
        {programmes.isPending ? (
          <Loading />
        ) : programmes.isError ? (
          <ErrorNote error={programmes.error} />
        ) : !programme ? (
          <EmptyState title={t('common.noProgramme')} />
        ) : (
          <WorkspaceContext value={{ user, programme }}>
            <Outlet />
          </WorkspaceContext>
        )}
      </main>
    </div>
  )
}

export function HomeRedirect() {
  const session = useSession()
  if (session.isPending) return <Loading />
  const user = session.data
  if (!user) return <Navigate to="/sign-in" replace />
  return <Navigate to={SCREEN_PATH[ROLE_ACCESS[user.role].home]} replace />
}
