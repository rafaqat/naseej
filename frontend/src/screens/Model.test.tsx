import { act, screen, within } from '@testing-library/react'
import { Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ElementDetail, Upload } from '../api/types'
import i18n from '../i18n'
import { PROGRAMME, renderInWorkspace, stubApi } from '../test/render'
import { ElementDetailView, ModelScreen } from './Model'

const detail: ElementDetail = {
  element: {
    id: 'el-1',
    global_id: '2O2Fr$t4X7Zf8NOew3FLOH',
    ifc_class: 'IfcDoor',
    name: 'Door D-01',
    changed: true,
    issue_count: 1,
    status: 'repaired',
  },
  properties_before: [],
  properties_after: [],
  applications: [],
  ids_results: [
    {
      kind: 'baseline',
      phase: 'after_repair',
      specification: 'Elements have descriptions',
      passed: false,
      reason: 'Description is empty',
    },
    {
      kind: 'programme',
      phase: 'before_repair',
      specification: 'Doors declare a fire rating',
      passed: false,
      reason: 'Pset_DoorCommon.FireRating is missing',
    },
    {
      kind: 'programme',
      phase: 'after_repair',
      specification: 'Doors declare a fire rating',
      passed: true,
    },
  ],
}

const upload: Upload = {
  id: 'up-a',
  programme_id: PROGRAMME.id,
  company: { id: 'c', name: 'Al Bina Contracting', kind: 'contractor' },
  file_name: 'contractor_a.ifc',
  status: 'done',
  stats: {},
  created_at: '2026-12-12T10:00:00Z',
  has_repaired_file: false,
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await act(() => i18n.changeLanguage('en'))
})

describe('ElementDetailView', () => {
  it('groups IDS results by rule set kind, programme first, and labels the baseline model hygiene', async () => {
    renderInWorkspace(<ElementDetailView detail={detail} />, 'owner')

    expect(screen.getByTestId('issue-count').textContent).toBe(
      'Failed specifications after repair, model hygiene included: 1',
    )

    const groups = screen.getAllByTestId('ids-group')
    expect(groups.map((group) => within(group).getByRole('heading').textContent)).toEqual([
      'Programme rules',
      'Model hygiene',
    ])
    const [programme, baseline] = groups as [HTMLElement, HTMLElement]
    expect(
      within(programme)
        .getAllByRole('row')
        .map((row) => row.textContent),
    ).toEqual([
      'Before repairDoors declare a fire ratingFailedPset_DoorCommon.FireRating is missing',
      'After repairDoors declare a fire ratingPassed',
    ])
    expect(
      within(baseline)
        .getAllByRole('row')
        .map((row) => row.textContent),
    ).toEqual(['After repairElements have descriptionsFailedDescription is empty'])

    await act(() => i18n.changeLanguage('ar'))
    expect(within(baseline).getByRole('heading').textContent).toBe('جودة بيانات النموذج')
  })
})

describe('ModelScreen', () => {
  it('says the Issues view lists programme failures only when it is empty', async () => {
    stubApi({
      'GET /api/v1/uploads/up-a': upload,
      'GET /api/v1/uploads/up-a/elements': { elements: [], total: 0, page: 1, per_page: 50 },
      'GET /api/v1/uploads/up-a/check_results': { check_results: [] },
    })
    renderInWorkspace(
      <Routes>
        <Route path="/uploads/:id/model" element={<ModelScreen />} />
      </Routes>,
      'owner',
      '/uploads/up-a/model',
    )

    expect((await screen.findByTestId('elements-empty')).textContent).toBe(
      'No element fails the programme rules. Model hygiene results are under IDS checks.',
    )
    await act(() => i18n.changeLanguage('ar'))
    expect(screen.getByTestId('elements-empty').textContent).toBe(
      'لا يفشل أي عنصر في قواعد البرنامج. نتائج جودة بيانات النموذج تحت فحوص IDS.',
    )
  })
})
