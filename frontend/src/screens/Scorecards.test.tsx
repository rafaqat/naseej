import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CheckResult, Scorecard } from '../api/types'
import i18n from '../i18n'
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
    hygiene_pass_rate_before: 0.77,
    hygiene_pass_rate_after: 0.77,
    score: 92.4,
    is_generated: generated,
    recall: generated ? 0.95 : null,
  }
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await act(() => i18n.changeLanguage('en'))
})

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
          {
            ...check('cr-hygiene', 'before_repair', true),
            rule_set: { id: 'rs-b', name: 'Baseline model hygiene', kind: 'baseline' },
          },
          check('cr-before', 'before_repair', true),
          check('cr-after', 'after_repair', false),
        ],
      },
    })
    renderInWorkspace(<ScorecardsScreen />, 'owner')

    const row = await screen.findByTestId('scorecard-row')
    const [link, hygieneLink] = (await within(row).findAllByTestId('bcf-link')) as [
      HTMLElement,
      HTMLElement,
    ]
    expect(link.textContent).toBe('Download BCF issues, Before repair')
    expect(link).toHaveAttribute('href', '/api/v1/check_results/cr-before/bcf')
    expect(link).toHaveAttribute('download', 'contractor_b-programme-before_repair.bcf')
    expect(hygieneLink.textContent).toBe('Download model hygiene BCF issues, Before repair')
    expect(hygieneLink).toHaveAttribute('download', 'contractor_b-baseline-before_repair.bcf')
    expect(within(row).getAllByTestId('bcf-link')).toHaveLength(2)
  })

  it('shows model hygiene apart from the programme pass rate and the score', async () => {
    stubApi({
      [`GET /api/v1/programmes/${PROGRAMME.id}/scorecards`]: {
        scorecards: [
          card('b', 'contractor_b.ifc', true),
          {
            ...card('r', 'old.ifc', false),
            hygiene_pass_rate_before: null,
            hygiene_pass_rate_after: null,
          },
        ],
      },
      'GET /api/v1/uploads/upload-b/check_results': { check_results: [] },
      'GET /api/v1/uploads/upload-r/check_results': { check_results: [] },
    })
    renderInWorkspace(<ScorecardsScreen />, 'owner')

    const [checked, unchecked] = (await screen.findAllByTestId('hygiene-rate')) as [
      HTMLElement,
      HTMLElement,
    ]
    expect(checked.textContent).toBe('77%77%')
    expect(unchecked.textContent).toBe('Not checkedNot checked')
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent)
    expect(headers).toContain('Programme IDS pass rate')
    expect(headers).toContain('Model hygieneBuilt-in data-quality checks, not part of the score')
    expect(screen.getAllByTestId('scorecard-row')[0]).toHaveAttribute('data-hygiene-after', '0.77')

    await act(() => i18n.changeLanguage('ar'))
    expect(screen.getAllByTestId('hygiene-header')[0]!.textContent).toBe(
      'جودة بيانات النموذجفحوص مدمجة لجودة البيانات، لا تدخل في الدرجة',
    )
    expect(screen.getAllByTestId('hygiene-rate')[1]!.textContent).toBe('لم يُفحصلم يُفحص')
  })
})
