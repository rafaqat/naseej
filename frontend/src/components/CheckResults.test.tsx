import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CheckResult } from '../api/types'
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

afterEach(() => vi.unstubAllGlobals())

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
})
