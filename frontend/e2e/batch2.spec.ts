import { expect, test, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

// Admin management, plain-language rule drafting and the edit dialog against the real stack.
// Fixtures: docs/demo-fixtures.md (seeded users, "Recorded IDS drafts", programme rules).
const ROOT = new URL('../../data/', import.meta.url)
const DEMO_IDS = fileURLToPath(new URL('ids/demo_programme.ids', ROOT))
const CONTRACTOR_A = fileURLToPath(new URL('samples/contractor_a.ifc', ROOT))
const PASSWORD = 'naseej-demo'
const DRAFT_TEXT = 'Every door needs a fire rating'
const DEMO_RULES = 'Demo programme rules'
const PIPELINE_TIMEOUT = 3 * 60_000

async function signIn(page: Page, email: string) {
  await page.goto('/sign-in')
  await page.getByTestId('email').fill(email)
  await page.getByTestId('password').fill(PASSWORD)
  await page.getByTestId('sign-in-submit').click()
  await expect(page.getByTestId('current-user')).toBeVisible()
}

const activeRuleSet = (page: Page) => page.locator('[data-testid="rule-set"][data-active="true"]')

test('admin creates a company and a user, then deletes the user', async ({ page }) => {
  const stamp = Date.now()
  const company = `E2E Contracting ${stamp}`
  const name = `E2E Contractor ${stamp}`

  await signIn(page, 'admin@naseej.test')
  await page.getByTestId('nav-admin').click()

  await page.getByTestId('admin-tab-companies').click()
  await page.getByTestId('admin-new').click()
  const companyDialog = page.getByTestId('admin-dialog')
  await companyDialog.getByTestId('field-name').fill(company)
  await companyDialog.getByTestId('field-kind').selectOption('contractor')
  await companyDialog.getByTestId('dialog-save').click()
  await expect(companyDialog).toHaveCount(0)
  await expect(page.locator(`[data-testid="admin-row"][data-name="${company}"]`)).toBeVisible()

  await page.getByTestId('admin-tab-users').click()
  await page.getByTestId('admin-new').click()
  const userDialog = page.getByTestId('admin-dialog')
  await userDialog.getByTestId('field-name').fill(name)
  await userDialog.getByTestId('field-email').fill(`e2e.${stamp}@naseej.test`)
  await userDialog.getByTestId('field-role').selectOption('contractor')
  await userDialog.getByTestId('field-company').selectOption({ label: company })
  await userDialog.getByTestId('field-password').fill('naseej-e2e-password')
  await userDialog.getByTestId('dialog-save').click()
  await expect(userDialog).toHaveCount(0)
  const row = page.locator(`[data-testid="admin-row"][data-name="${name}"]`)
  await expect(row).toContainText(company)

  await row.getByTestId('admin-delete').click()
  await expect(page.getByTestId('confirm-dialog')).toContainText(`Delete ${name}?`)
  await page.getByTestId('confirm-button').click()
  await expect(row).toHaveCount(0)
})

test('owner drafts a rule from plain language and makes it the active rule set', async ({
  page,
}) => {
  await signIn(page, 'owner@naseej.test')
  await page.getByTestId('nav-rules').click()

  await page.getByTestId('draft-text').fill(DRAFT_TEXT)
  await page.getByTestId('draft-submit').click()
  const result = page.getByTestId('draft-result')
  await expect(result.getByTestId('draft-validity')).toHaveAttribute('data-valid', 'true')
  await expect(result.getByTestId('specification')).toContainText('IfcDoor')
  await expect(result.getByTestId('specification')).toContainText('Pset_DoorCommon.FireRating')
  await result.getByTestId('draft-xml').locator('summary').click()
  await expect(result.getByTestId('draft-xml').locator('pre')).toContainText('<ids')

  await result.getByTestId('draft-use').click()
  await expect(page.getByTestId('draft-used')).toBeVisible()
  await expect(activeRuleSet(page)).toHaveAttribute('data-name', DRAFT_TEXT)
  await expect(page.getByTestId('active-specifications')).toContainText('FireRating')

  // Put the seeded programme rules back so demo.spec.ts checks against them.
  await page.getByTestId('ids-input').setInputFiles(DEMO_IDS)
  await page.getByTestId('ids-name').fill(DEMO_RULES)
  await page.getByTestId('ids-submit').click()
  await expect(activeRuleSet(page)).toHaveAttribute('data-name', DEMO_RULES)
})

test('engineer opens the edit dialog on a proposal', async ({ page }) => {
  await signIn(page, 'engineer@naseej.test')
  await page.getByTestId('nav-review').click()
  await expect(page.getByTestId('review-pending').or(page.getByTestId('empty-state'))).toBeVisible()

  if ((await page.getByTestId('review-group').count()) === 0) {
    await page.getByTestId('sign-out').click()
    await signIn(page, 'contractor.a@naseej.test')
    await page.getByTestId('nav-uploads').click()
    await page.getByTestId('ifc-input').setInputFiles(CONTRACTOR_A)
    const created = page.waitForResponse(
      (r) => r.request().method() === 'POST' && /\/programmes\/[^/]+\/uploads$/.test(r.url()),
    )
    await page.getByTestId('upload-submit').click()
    const { id } = (await (await created).json()) as { id: string }
    const row = page.locator(`[data-testid="upload-row"][data-upload-id="${id}"]`)
    await expect(row).toHaveAttribute('data-status', /^(awaiting_review|done)$/, {
      timeout: PIPELINE_TIMEOUT,
    })
    test.skip(
      (await row.getAttribute('data-status')) === 'done',
      "Every field of contractor A is already in the library, so there is no proposal to edit. Run this spec on a fresh 'make demo' database.",
    )
    await page.getByTestId('sign-out').click()
    await signIn(page, 'engineer@naseej.test')
    await page.getByTestId('nav-review').click()
  }

  const group = page.getByTestId('review-group').first()
  const source = (await group.getAttribute('data-group-key')) ?? ''
  await group.getByTestId('edit-button').click()

  const dialog = page.getByTestId('edit-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Edit mapping' })).toBeVisible()
  await expect(dialog.getByTestId('edit-target').first()).toBeVisible()
  await dialog.getByTestId('concept-search').first().fill('FireRating')
  await expect(dialog.getByRole('button', { name: /Pset_DoorCommon\.FireRating/ })).toBeVisible()

  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(
    page.locator(`[data-testid="review-group"][data-group-key="${source}"]`),
  ).toBeVisible()
})
