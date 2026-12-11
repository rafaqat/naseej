import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CheckResult } from '../api/types'
import i18n from '../i18n'
import { renderInWorkspace, stubApi } from '../test/render'
import { CheckResultList } from './CheckResults'

const result = (id: string, phase: CheckResult['phase'], hasBcf: boolean): CheckResult => ({
  id,
  phase,
  rule_set: { id: 'rs', name: 'Demo programme rules', kind: 'programme' },
  passed: phase === 'after_repair' ? 27 : 6,
  failed: phase === 'after_repair' ? 0 : 21,
  pass_rate: phase === 'after_repair' ? 1 : 0.22,
  specifications: [],
  has_bcf: hasBcf,
})

const hygiene = (id: string, phase: CheckResult['phase']): CheckResult => ({
  id,
  phase,
  rule_set: { id: 'rs-baseline', name: 'Baseline model hygiene', kind: 'baseline' },
  passed: 100,
  failed: 30,
  pass_rate: 0.77,
  specifications: [],
  has_bcf: true,
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await act(() => i18n.changeLanguage('en'))
})

describe('CheckResultList', () => {
  it('summarises each check and links its BCF issues when it has them', async () => {
    stubApi({
      'GET /api/v1/uploads/up-a/check_results': {
        check_results: [
          result('cr-1', 'before_repair', true),
          result('cr-2', 'after_repair', false),
        ],
      },
    })
    renderInWorkspace(<CheckResultList uploadId="up-a" fileName="contractor_a.ifc" />, 'owner')

    const [before, after] = (await screen.findAllByTestId('check-result')) as [
      HTMLElement,
      HTMLElement,
    ]
    expect(before.textContent).toBe(
      'Before repairDemo programme rules: 6 passed, 21 failed22%Download BCF issues, Before repair',
    )
    expect(within(before).getByTestId('bcf-link')).toHaveAttribute(
      'href',
      '/api/v1/check_results/cr-1/bcf',
    )
    expect(after.textContent).toBe('After repairDemo programme rules: 27 passed, 0 failed100%')
  })

  it('groups the checks by rule set kind, programme first, and names each BCF file by kind', async () => {
    stubApi({
      'GET /api/v1/uploads/up-a/check_results': {
        check_results: [
          hygiene('cr-h1', 'before_repair'),
          result('cr-1', 'before_repair', true),
          hygiene('cr-h2', 'after_repair'),
          result('cr-2', 'after_repair', true),
        ],
      },
    })
    renderInWorkspace(<CheckResultList uploadId="up-a" fileName="contractor_a.ifc" />, 'owner')

    const groups = await screen.findAllByTestId('check-group')
    expect(groups.map((group) => within(group).getByRole('heading').textContent)).toEqual([
      'Programme rules',
      'Model hygiene',
    ])
    const [programme, baseline] = groups as [HTMLElement, HTMLElement]
    expect(
      within(programme)
        .getAllByTestId('bcf-link')
        .map((link) => link.getAttribute('download')),
    ).toEqual([
      'contractor_a-programme-before_repair.bcf',
      'contractor_a-programme-after_repair.bcf',
    ])
    expect(
      within(baseline)
        .getAllByTestId('check-result')
        .map((li) => li.textContent),
    ).toEqual([
      'Before repairBaseline model hygiene: 100 passed, 30 failed77%Download model hygiene BCF issues, Before repair',
      'After repairBaseline model hygiene: 100 passed, 30 failed77%Download model hygiene BCF issues, After repair',
    ])
    expect(
      within(baseline)
        .getAllByTestId('bcf-link')
        .map((link) => link.getAttribute('download')),
    ).toEqual(['contractor_a-baseline-before_repair.bcf', 'contractor_a-baseline-after_repair.bcf'])

    await act(() => i18n.changeLanguage('ar'))
    expect(within(baseline).getByRole('heading').textContent).toBe('جودة بيانات النموذج')
    expect(within(programme).getByRole('heading').textContent).toBe('قواعد البرنامج')
    expect(within(baseline).getAllByTestId('bcf-link')[1]!.textContent).toBe(
      'نزّل مشكلات BCF لجودة بيانات النموذج، بعد الإصلاح',
    )
  })
})
