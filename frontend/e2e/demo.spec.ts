import { expect, test, type Locator, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

// SPEC §15: contractor A's model is repaired with live approvals, then contractor B's model with
// the same fields is repaired with no human step. Fixtures: docs/demo-fixtures.md.
const SAMPLES = fileURLToPath(new URL('../../data/samples/', import.meta.url))
const PASSWORD = 'naseej-demo'
const PIPELINE_TIMEOUT = 3 * 60_000

async function signIn(page: Page, email: string) {
  await page.goto('/sign-in')
  await page.getByTestId('email').fill(email)
  await page.getByTestId('password').fill(PASSWORD)
  await page.getByTestId('sign-in-submit').click()
  await expect(page.getByTestId('current-user')).toBeVisible()
}

async function signOut(page: Page) {
  await page.getByTestId('sign-out').click()
  await expect(page.getByTestId('sign-in-submit')).toBeVisible()
}

async function upload(page: Page, name: string): Promise<Locator> {
  await page.getByTestId('nav-uploads').click()
  await page.getByTestId('ifc-input').setInputFiles(`${SAMPLES}${name}.ifc`)
  await page.getByTestId('answer-key-input').setInputFiles(`${SAMPLES}${name}.answer_key.json`)
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/programmes\/[^/]+\/uploads$/.test(r.url()),
  )
  await page.getByTestId('upload-submit').click()
  const response = await created
  expect(response.status()).toBe(201)
  const { id } = (await response.json()) as { id: string }
  return page.locator(`[data-testid="upload-row"][data-upload-id="${id}"]`)
}

async function statusOf(row: Locator): Promise<string> {
  return (await row.getAttribute('data-status')) ?? ''
}

test('contractor A is repaired with approvals, contractor B with none', async ({ page }) => {
  await signIn(page, 'contractor.a@naseej.test')
  const rowA = await upload(page, 'contractor_a')
  const uploadIdA = await rowA.getAttribute('data-upload-id')
  await expect(rowA).toHaveAttribute('data-status', 'awaiting_review', {
    timeout: PIPELINE_TIMEOUT,
  })
  await signOut(page)

  await signIn(page, 'engineer@naseej.test')
  await page.getByTestId('nav-review').click()
  await expect(page.getByTestId('review-group').first()).toBeVisible()
  const safetyRows = page.locator('[data-testid="review-group"][data-safety-critical="true"]')
  const safetyCount = await safetyRows.count()
  expect(safetyCount).toBeGreaterThan(0)

  const bulk = page.getByTestId('bulk-approve')
  await expect(bulk).toBeEnabled()
  await bulk.click()
  await expect(page.getByTestId('bulk-result')).toBeVisible()
  await expect(safetyRows).toHaveCount(safetyCount)

  const approve = page.getByTestId('approve-button')
  for (let remaining = await approve.count(); remaining > 0; remaining = await approve.count()) {
    await approve.first().click()
    await expect(approve).toHaveCount(remaining - 1)
  }
  await expect(page.getByTestId('empty-state')).toBeVisible()
  await expect(page.getByTestId('approved-by').first()).toContainText('Approved by')

  await page.getByTestId('nav-uploads').click()
  const engineerRowA = page.locator(`[data-testid="upload-row"][data-upload-id="${uploadIdA}"]`)
  await expect(engineerRowA).toHaveAttribute('data-status', 'done', { timeout: PIPELINE_TIMEOUT })
  await signOut(page)

  await signIn(page, 'contractor.b@naseej.test')
  const rowB = await upload(page, 'contractor_b')
  const seen = new Set<string>()
  await expect
    .poll(
      async () => {
        const status = await statusOf(rowB)
        seen.add(status)
        return status
      },
      { timeout: PIPELINE_TIMEOUT, intervals: [250] },
    )
    .toBe('done')
  expect([...seen]).not.toContain('awaiting_review')
  await expect(rowB.getByTestId('step-review')).toHaveAttribute('data-state', 'skipped')
  await expect(rowB.getByTestId('no-review-needed')).toBeVisible()

  const uploadIdB = await rowB.getAttribute('data-upload-id')
  await page.getByTestId('nav-scorecards').click()
  const card = page.locator(`[data-testid="scorecard-row"][data-upload-id="${uploadIdB}"]`)
  await expect(card).toBeVisible()
  expect(Number(await card.getAttribute('data-auto-recovered'))).toBeGreaterThan(0)
  const before = Number(await card.getAttribute('data-pass-before'))
  const after = Number(await card.getAttribute('data-pass-after'))
  expect(after).toBeGreaterThan(before)

  await page.getByTestId('lang-ar').click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
})
