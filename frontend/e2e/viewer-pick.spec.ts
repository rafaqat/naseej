import { expect, test } from '@playwright/test'
import { CONTRACTOR_A, UPLOAD_ID, elementsOf, mockViewerApi } from './viewer-mock.ts'

// Click-to-select in the real viewer: web-ifc parses contractor A, the raycast runs on a real WebGL
// canvas, and the hit's GlobalId opens the element panel.
const elements = elementsOf(CONTRACTOR_A)

test('clicking the model selects the element under the pointer', async ({ page }) => {
  expect(elements.length).toBe(22)
  await mockViewerApi(page, CONTRACTOR_A, elements)
  await page.goto(`/uploads/${UPLOAD_ID}/model`)

  const viewer = page.getByTestId('ifc-viewer')
  await expect(viewer.locator('canvas')).toBeVisible()
  await expect(page.getByText('Loading the repaired model…')).toHaveCount(0, { timeout: 60_000 })
  await expect(page.getByTestId('element-detail')).toHaveCount(0)

  const box = (await viewer.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)

  const detail = page.getByTestId('element-detail')
  await expect(detail).toBeVisible()
  const globalId = (await detail.locator('dd bdi').first().textContent()) ?? ''
  expect(elements.map((e) => e.global_id)).toContain(globalId)
  await expect(page.locator('[data-testid="element-row"][aria-current="true"]')).toHaveCount(1)
})
