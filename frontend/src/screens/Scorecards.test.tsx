import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CheckResult, Scorecard } from '../api/types'
import { PROGRAMME, renderInWorkspace, stubApi } from '../test/render'
import { ScorecardsScreen } from './Scorecards'

function card(id: string, fileName: string, generated: boolean): Scorecard {
  return {
    id,
    upload_id: `upload-${id}`,
    company: { id: `company-${id}`, name: `Company ${id}`, kind: 'contractor' },
    file_name: fileName,
    created_at: '2026-12-12T10:00:00Z',
    recovered_props: 40,
    auto_recovered_props: generated ? 38 : 0,
    unmapped_props: 2,
    reclassified_elements: 3,
    ids_pass_rate_before: 0.25,
    ids_pass_rate_after: 1,
    score: 92.4,
    is_generated: generated,
    recall: generated ? 0.95 : null,
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('ScorecardsScreen', () => {
  it('labels recall only on generated files and real files as having no answer key', async () => {
    stubApi({
      [`GET /api/v1/programmes/${PROGRAMME.id}/scorecards`]: {
        scorecards: [
          card('b', 'contractor_b.ifc', true),
          card('r', 'TestModel_IFC4Add2.ifc', false),
        ],
      },
      'GET /api/v1/uploads/upload-b/check_results': { check_results: [] },
      'GET /api/v1/uploads/upload-r/check_results': { check_results: [] },
    })
    renderInWorkspace(<ScorecardsScreen />, 'owner')

    const generated = await screen.findByTestId('generated-label')
    expect(generated.textContent).toContain('Recall against answer key: 95%')
    expect(screen.getByTestId('real-file-label').textContent).toBe(
      'Real-file result, no answer key',
    )
    expect(screen.getAllByText('Recall against answer key', { exact: false })).toHaveLength(1)
    expect(document.body.textContent).not.toMatch(/accuracy|code compliant/i)
    expect(screen.getAllByTestId('auto-recovered').map((cell) => cell.textContent)).toEqual([
      '38',
      '0',
    ])
  })

  it('links the BCF issues of each check that produced them', async () => {
    const check = (id: string, phase: CheckResult['phase'], hasBcf: boolean): CheckResult => ({
      id,
      phase,
      rule_set: { id: 'rs', name: 'Demo programme rules', kind: 'programme' },
      passed: phase === 'after_repair' ? 27 : 6,
      failed: phase === 'after_repair' ? 0 : 21,
      pass_rate: phase === 'after_repair' ? 1 : 0.22,
      specifications: [],
      has_bcf: hasBcf,
    })
    stubApi({
      [`GET /api/v1/programmes/${PROGRAMME.id}/scorecards`]: {
        scorecards: [card('b', 'contractor_b.ifc', true)],
      },
      'GET /api/v1/uploads/upload-b/check_results': {
        check_results: [
          check('cr-before', 'before_repair', true),
          check('cr-after', 'after_repair', false),
        ],
      },
    })
    renderInWorkspace(<ScorecardsScreen />, 'owner')

    const row = await screen.findByTestId('scorecard-row')
    const link = await within(row).findByTestId('bcf-link')
    expect(link.textContent).toBe('Download BCF issues, Before repair')
    expect(link).toHaveAttribute('href', '/api/v1/check_results/cr-before/bcf')
    expect(link).toHaveAttribute('download', 'contractor_b-before_repair.bcf')
    expect(within(row).getAllByTestId('bcf-link')).toHaveLength(1)
  })
})
