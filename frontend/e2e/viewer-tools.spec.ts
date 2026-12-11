import { expect, test, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { CONTRACTOR_A_REPAIRED, UPLOAD_ID, elementsOf, mockViewerApi } from './viewer-mock.ts'

// The model-view toolbar on the repaired contractor A file. Visibility is read back from the
// fragments model through the viewer's data-visible-classes attribute.
const elements = elementsOf(CONTRACTOR_A_REPAIRED)
const SHOTS = fileURLToPath(new URL('../../.playwright-mcp/', import.meta.url))
const ALL_CLASSES = 'IFCBUILDINGELEMENTPROXY IFCDOOR IFCSLAB IFCUNITARYEQUIPMENT IFCWALL'

async function openViewer(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await mockViewerApi(page, CONTRACTOR_A_REPAIRED, elements)
  await page.goto(`/uploads/${UPLOAD_ID}/model`)
  await expect(page.getByText('Loading the repaired model…')).toHaveCount(0, { timeout: 60_000 })
  const viewer = page.getByTestId('ifc-viewer')
  await expect(viewer).toHaveAttribute('data-visible-classes', ALL_CLASSES)
  return viewer
}

const shoot = (page: Page, name: string) =>
  page.locator('main').screenshot({ path: `${SHOTS}viewer-${name}.png` })

test('filters the model by IFC class', async ({ page }) => {
  expect(elements.filter((e) => e.ifc_class === 'IfcUnitaryEquipment')).toHaveLength(4)
  const offOrigin: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).hostname !== 'localhost') offOrigin.push(request.url())
  })
  const viewer = await openViewer(page)
  expect(offOrigin, 'wasm, worker and fonts come from our own origin').toEqual([])
  await shoot(page, 'default')

  const doors = page.getByTestId('quick-IFCDOOR')
  await expect(doors).toHaveText('Doors (6)')
  await page.getByTestId('class-filter').locator('summary').click()
  await page.getByRole('button', { name: 'Show only: IfcDoor' }).click()
  await expect(viewer).toHaveAttribute('data-visible-classes', 'IFCDOOR')
  await expect(doors).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('class-filter').locator('summary').click()

  const acUnits = page.getByTestId('quick-IFCUNITARYEQUIPMENT')
  await expect(acUnits).toHaveText('AC units (4)')
  await acUnits.click()
  await expect(viewer).toHaveAttribute('data-visible-classes', 'IFCUNITARYEQUIPMENT')
  await shoot(page, 'ac-units')

  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(viewer).toHaveAttribute('data-visible-classes', ALL_CLASSES)
})

test('isolates the selected element and resets the view', async ({ page }) => {
  const viewer = await openViewer(page)
  const isolate = page.getByRole('button', { name: 'Isolate selection' })
  await expect(isolate).toBeDisabled()

  const door = elements.find((e) => e.ifc_class === 'IfcDoor')!
  await page.getByTestId('element-row').filter({ hasText: door.name! }).click()
  await expect(page.getByTestId('element-detail')).toBeVisible()
  await shoot(page, 'selection')

  await isolate.click()
  await expect(viewer).toHaveAttribute('data-view', 'isolated')
  await expect(viewer).toHaveAttribute('data-visible-classes', 'IFCDOOR')

  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(viewer).toHaveAttribute('data-view', 'all')
  await expect(viewer).toHaveAttribute('data-visible-classes', ALL_CLASSES)
})

test('adds a section plane by double-click and deletes it', async ({ page }) => {
  const viewer = await openViewer(page)
  await page.getByRole('button', { name: 'Section plane', exact: true }).click()
  await expect(page.getByText('Double-click a face to add a section plane.')).toBeVisible()

  const box = (await viewer.boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.dblclick(x, y)
  await expect(viewer).toHaveAttribute('data-section-planes', '1')
  // The plane starts on the clicked face; dragging its arrow moves the cut into the building.
  await page.mouse.move(x, y + 20)
  await page.mouse.down()
  await page.mouse.move(x, y + 70, { steps: 10 })
  await page.mouse.up()
  await shoot(page, 'section-plane')

  await page.getByRole('button', { name: 'Delete section planes (1)' }).click()
  await expect(viewer).toHaveAttribute('data-section-planes', '0')
})
