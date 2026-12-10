import { expect, test, type Page, type Route } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Click-to-select in the real viewer: web-ifc parses contractor A, the fragments raycast runs on a
// real WebGL canvas, and the hit's GlobalId opens the element panel. The API is mocked, so only
// the Vite dev server needs to run.
const IFC_PATH = fileURLToPath(new URL('../../data/samples/contractor_a.ifc', import.meta.url))
const IFC = readFileSync(IFC_PATH)
const UPLOAD_ID = '00000000-0000-4000-8000-0000000000aa'
const COMPANY = { id: 'co-a', name: 'Al Bina Contracting', kind: 'contractor' }

const STATUS_BY_CLASS: Record<string, 'repaired' | 'failing' | 'passing'> = {
  IfcWall: 'passing',
  IfcDoor: 'repaired',
  IfcSlab: 'passing',
  IfcBuildingElementProxy: 'failing',
}

const elements = [
  ...IFC.toString('latin1').matchAll(
    /=IFC(WALL|DOOR|SLAB|BUILDINGELEMENTPROXY)\('([^']+)',[^,]*,'([^']*)'/g,
  ),
].map(([, upper, globalId, name]) => {
  const ifcClass = Object.keys(STATUS_BY_CLASS).find((c) => c.toUpperCase() === `IFC${upper}`)!
  return {
    id: `el-${globalId}`,
    global_id: globalId!,
    ifc_class: ifcClass,
    name: name ?? null,
    changed: STATUS_BY_CLASS[ifcClass] === 'repaired',
    issue_count: STATUS_BY_CLASS[ifcClass] === 'failing' ? 1 : 0,
    status: STATUS_BY_CLASS[ifcClass]!,
  }
})

const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

async function mockApi(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/api/v1', '')
    if (path === '/session')
      return json(route, {
        user: {
          id: 'u1',
          email: 'owner@naseej.test',
          name: 'Demo owner',
          role: 'owner',
          company: COMPANY,
        },
      })
    if (path === '/programmes')
      return json(route, {
        programmes: [{ id: 'p1', name: 'Demo Programme', description: '', code: 'DemoProgramme' }],
      })
    if (path === `/uploads/${UPLOAD_ID}`)
      return json(route, {
        id: UPLOAD_ID,
        programme_id: 'p1',
        company: COMPANY,
        file_name: 'contractor_a.ifc',
        status: 'done',
        stats: {},
        has_repaired_file: true,
        created_at: '2026-12-10T10:00:00Z',
      })
    if (path === `/uploads/${UPLOAD_ID}/file`)
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: IFC })
    if (path === `/uploads/${UPLOAD_ID}/elements`)
      return json(route, { elements, page: 1, per_page: elements.length, total: elements.length })
    if (path === `/uploads/${UPLOAD_ID}/check_results`) return json(route, { check_results: [] })
    const element = elements.find((e) => path === `/elements/${e.id}`)
    if (element)
      return json(route, {
        element,
        properties_before: [],
        properties_after: [],
        applications: [],
        ids_results: [],
      })
    return route.fulfill({ status: 404, body: '{"error":{"code":"not_found","message":"mock"}}' })
  })
}

test('clicking the model selects the element under the pointer', async ({ page }) => {
  expect(elements.length).toBe(22)
  await mockApi(page)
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
