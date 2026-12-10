import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router'
import { PageHeader } from '../../components/ui'
import { useWorkspace } from '../../session'

const SECTIONS = ['users', 'companies', 'programmes'] as const

export function AdminScreen() {
  const { t } = useTranslation()
  const { access } = useWorkspace()
  return (
    <>
      <PageHeader title={t('admin.title')} intro={t('admin.intro')} />
      {!access.canAdminister ? (
        <p className="text-grey-600">{t('admin.readOnly')}</p>
      ) : (
        <>
          <nav
            aria-label={t('admin.sections')}
            className="mb-6 flex gap-1 border-b border-grey-200"
          >
            {SECTIONS.map((section) => (
              <NavLink
                key={section}
                to={`/admin/${section}`}
                data-testid={`admin-tab-${section}`}
                className={({ isActive }) =>
                  `-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${
                    isActive ? 'border-ink text-ink' : 'border-transparent text-grey-600'
                  }`
                }
              >
                {t(`admin.tabs.${section}`)}
              </NavLink>
            ))}
          </nav>
          <Outlet />
        </>
      )}
    </>
  )
}
