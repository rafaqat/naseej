import type { Page, Route } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// The viewer specs run against the Vite dev server only: the API is mocked here and serves a real
// IFC file, so web-ifc, fragments and WebGL all run for real in the browser.
const IFC_PATH = fileURLToPath(new URL('../../data/samples/contractor_a.ifc', import.meta.url))
export const CONTRACTOR_A = readFileSync(IFC_PATH)

// The repair reclassifies contractor A's split AC proxies as IfcUnitaryEquipment. The entities have
// the same attributes, so renaming them gives the class tree of the repaired file.
export const CONTRACTOR_A_REPAIRED = Buffer.from(
  CONTRACTOR_A.toString('latin1')
    .replace(/IFCBUILDINGELEMENTPROXYTYPE\(('[^']*',\$,'Split AC)/g, 'IFCUNITARYEQUIPMENTTYPE($1')
    .replace(/IFCBUILDINGELEMENTPROXY\(('[^']*',\$,'AC-)/g, 'IFCUNITARYEQUIPMENT($1'),
  'latin1',
)

export const UPLOAD_ID = '00000000-0000-4000-8000-0000000000aa'
const COMPANY = { id: 'co-a', name: 'Al Bina Contracting', kind: 'contractor' }

const STATUS_BY_CLASS: Record<string, 'repaired' | 'failing' | 'passing'> = {
  IfcWall: 'passing',
  IfcDoor: 'repaired',
  IfcSlab: 'passing',
  IfcBuildingElementProxy: 'failing',
  IfcUnitaryEquipment: 'repaired',
}

export type MockElement = {
  id: string
  global_id: string
  ifc_class: string
  name: string | null
  changed: boolean
  issue_count: number
  status: 'repaired' | 'failing' | 'passing'
}

export function elementsOf(ifc: Buffer): MockElement[] {
  const byUpper = new Map(Object.keys(STATUS_BY_CLASS).map((c) => [c.toUpperCase(), c]))
  return [...ifc.toString('latin1').matchAll(/=(IFC[A-Z]+)\('([^']+)',[^,]*,'([^']*)'/g)].flatMap(
    ([, upper, globalId, name]) => {
      const ifcClass = byUpper.get(upper!)
      if (!ifcClass) return []
      const status = STATUS_BY_CLASS[ifcClass]!
      return [
        {
          id: `el-${globalId}`,
          global_id: globalId!,
          ifc_class: ifcClass,
          name: name ?? null,
          changed: status === 'repaired',
          issue_count: status === 'failing' ? 1 : 0,
          status,
        },
      ]
    },
  )
}

const json = (route: Route, body: unknown) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

export async function mockViewerApi(page: Page, ifc: Buffer, elements: MockElement[]) {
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
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: ifc })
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
