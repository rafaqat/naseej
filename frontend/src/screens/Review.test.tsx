import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Proposal, ReviewGroup } from '../api/types'
import { PROGRAMME, renderInWorkspace, stubApi } from '../test/render'
import { ReviewScreen } from './Review'

const concept = {
  id: 'concept-fr',
  uri: 'ifc4x3:Pset_DoorCommon.FireRating',
  label: 'Pset_DoorCommon.FireRating',
  source: 'ifc' as const,
  kind: 'property' as const,
  is_extension: false,
  safety_critical: true,
  definition: 'Fire rating for this object.',
  doc_url: 'https://ifc43-docs.standards.buildingsmart.org/',
}

function proposal(id: string, confidence: number, safety: boolean): Proposal {
  return {
    rank: 1,
    rule: {
      id,
      source: { source_pset: 'Identity Data', source_prop: id },
      outcome: 'transform',
      targets: [
        {
          concept,
          transforms: [
            { name: 'parse_number', args: {} },
            { name: 'format', args: { template: 'EI{}' } },
          ],
        },
      ],
      status: 'proposed',
      confidence,
      rationale: 'Minutes of fire resistance map to an EI class.',
      safety_critical: safety,
      proposed_by: 'ai',
    },
    samples: [{ before: '60 min', after: [{ label: 'FireRating', value: 'EI60' }] }],
  }
}

function group(key: string, p: Proposal): ReviewGroup {
  return {
    key,
    source: { source_pset: 'Identity Data', source_prop: key, source_tool: 'revit' },
    element_count: 6,
    ifc_classes: ['IfcDoor'],
    upload_ids: [],
    proposals: [p],
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('ReviewScreen', () => {
  it('flags safety-critical rows and leaves them out of bulk approve', async () => {
    const calls = stubApi({
      'GET /api/v1/review': {
        groups: [
          group('FR_Rating', proposal('FR_Rating', 0.95, true)),
          group('Workset', proposal('Workset', 0.97, false)),
        ],
      },
      'POST /api/v1/mapping_rules/bulk_approve': { approved: 1, skipped_safety_critical: 1 },
    })
    renderInWorkspace(<ReviewScreen />, 'engineer')

    const groups = await screen.findAllByTestId('review-group')
    const fireRating = groups.find((g) => g.dataset.groupKey === 'FR_Rating')!
    expect(within(fireRating).getByTestId('safety-flag').textContent).toBe('Safety-critical')
    expect(within(fireRating).getByText('parse_number › format "EI{}"')).toBeInTheDocument()
    expect(within(fireRating).getByText('EI60')).toBeInTheDocument()

    const bulk = screen.getByTestId('bulk-approve')
    expect(bulk.textContent).toBe('Approve all at 90% or above (1)')
    await userEvent.click(bulk)

    await waitFor(() =>
      expect(calls.find((c) => c.path === '/api/v1/mapping_rules/bulk_approve')?.body).toEqual({
        programme_id: PROGRAMME.id,
      }),
    )
    const decided = await screen.findByTestId('review-decided')
    expect(within(decided).getByTestId('approved-by').textContent).toContain(
      'Approved by Demo engineer',
    )
    expect(within(decided).queryByText('FR_Rating')).toBeNull()
  })

  it('hides decision buttons from owners', async () => {
    stubApi({
      'GET /api/v1/review': { groups: [group('Workset', proposal('Workset', 0.97, false))] },
    })
    renderInWorkspace(<ReviewScreen />, 'owner')
    await screen.findAllByTestId('review-group')
    expect(screen.queryByTestId('approve-button')).toBeNull()
    expect(
      screen.getByText('Only engineers approve, correct or reject mappings.'),
    ).toBeInTheDocument()
  })
})
