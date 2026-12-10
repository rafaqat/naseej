import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router'
import { useSession, useSignIn } from '../api/queries'
import type { Role } from '../api/types'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { buttonClass, Loading } from '../components/ui'
import { Wordmark } from '../components/Wordmark'

// docs/demo-fixtures.md: seeded demo users, shown as quick-fill buttons for the demo.
const DEMO_PASSWORD = 'naseej-demo'
const DEMO_USERS: { id: string; email: string; role: Role; company: string }[] = [
  {
    id: 'contractor-a',
    email: 'contractor.a@naseej.test',
    role: 'contractor',
    company: 'Al Bina Contracting',
  },
  {
    id: 'contractor-b',
    email: 'contractor.b@naseej.test',
    role: 'contractor',
    company: 'Gulf MEP Contractors',
  },
  { id: 'engineer', email: 'engineer@naseej.test', role: 'engineer', company: 'Programme PMC' },
  { id: 'owner', email: 'owner@naseej.test', role: 'owner', company: 'Programme Owner' },
  { id: 'admin', email: 'admin@naseej.test', role: 'admin', company: 'Programme Owner' },
]

const inputClass =
  'w-full rounded border border-grey-300 px-3 py-2 text-base text-ink focus:border-ink focus:outline-none'

export function SignInScreen() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const session = useSession()
  const signIn = useSignIn()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  if (session.isPending) return <Loading />
  if (session.data) return <Navigate to="/" replace />

  function submit(event: FormEvent) {
    event.preventDefault()
    signIn.mutate({ email, password }, { onSuccess: () => void navigate('/') })
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <section className="flex flex-col justify-between bg-ink text-white">
        <div className="band h-16" aria-hidden />
        <div className="px-10 py-12">
          <Wordmark inverted />
          <p className="mt-6 max-w-sm text-2xl font-semibold leading-snug">{t('signIn.tagline')}</p>
        </div>
        <div className="band h-16" aria-hidden />
      </section>

      <section className="flex flex-col px-8 py-8">
        <div className="flex justify-end">
          <LanguageSwitch />
        </div>
        <div className="mx-auto my-auto w-full max-w-sm py-10">
          <h1 className="text-2xl font-bold">{t('signIn.title')}</h1>
          <form className="mt-6 space-y-4" onSubmit={submit}>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">{t('signIn.email')}</span>
              <input
                className={inputClass}
                type="email"
                autoComplete="username"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="email"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">{t('signIn.password')}</span>
              <input
                className={inputClass}
                type="password"
                autoComplete="current-password"
                required
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-testid="password"
              />
            </label>
            {signIn.isError && (
              <p role="alert" className="text-brand">
                {t('signIn.failed')}
              </p>
            )}
            <button
              type="submit"
              className={`${buttonClass.primary} w-full`}
              disabled={signIn.isPending}
              data-testid="sign-in-submit"
            >
              {signIn.isPending ? t('signIn.submitting') : t('signIn.submit')}
            </button>
          </form>

          <div className="mt-10">
            <h2 className="text-sm font-semibold">{t('signIn.demoUsers')}</h2>
            <p className="text-sm text-grey-600">{t('signIn.demoHint')}</p>
            <ul className="mt-3 grid gap-2">
              {DEMO_USERS.map((user) => (
                <li key={user.id}>
                  <button
                    type="button"
                    data-testid={`quick-fill-${user.id}`}
                    onClick={() => {
                      setEmail(user.email)
                      setPassword(DEMO_PASSWORD)
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded border border-grey-300 px-3 py-2 text-start text-sm hover:border-ink"
                  >
                    <span>
                      <span className="block font-semibold">{t(`roles.${user.role}`)}</span>
                      <span className="block text-grey-600">{user.company}</span>
                    </span>
                    <bdi dir="ltr" className="text-grey-600">
                      {user.email}
                    </bdi>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  )
}
