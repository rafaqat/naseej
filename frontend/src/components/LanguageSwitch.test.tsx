import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import { LanguageSwitch } from './LanguageSwitch'

afterEach(async () => {
  await act(() => i18n.changeLanguage('en'))
})

describe('LanguageSwitch', () => {
  it('switches the document to RTL Arabic and back', async () => {
    render(<LanguageSwitch />)
    await userEvent.click(screen.getByRole('button', { name: 'العربية' }))
    expect(document.documentElement.getAttribute('dir')).toBe('rtl')
    expect(document.documentElement.getAttribute('lang')).toBe('ar')
    expect(screen.getByRole('group').getAttribute('aria-label')).toBe('اللغة')

    await userEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(document.documentElement.getAttribute('dir')).toBe('ltr')
  })
})
