import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Upload } from '../api/types'
import { PROGRAMME, renderInWorkspace, stubApi } from '../test/render'
import { UploadsScreen } from './Uploads'

function upload(
  id: string,
  fileName: string,
  status: Upload['status'],
  stats: Upload['stats'],
): Upload {
  return {
    id,
    programme_id: PROGRAMME.id,
    company: { id: 'c', name: 'Gulf MEP Contractors', kind: 'contractor' },
    file_name: fileName,
    status,
    stats,
    created_at: id === 'b' ? '2026-12-12T10:05:00Z' : '2026-12-12T10:00:00Z',
    has_repaired_file: status === 'done',
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('UploadsScreen', () => {
  it('marks an upload that skipped review and lists the newest first', async () => {
    const a = upload('a', 'contractor_a.ifc', 'awaiting_review', {
      proposed_count: 10,
      pending_review_count: 10,
    })
    const b = upload('b', 'contractor_b.ifc', 'done', { proposed_count: 0, auto_applied_count: 41 })
    stubApi({
      [`GET /api/v1/programmes/${PROGRAMME.id}/uploads`]: { uploads: [a, b] },
      'GET /api/v1/uploads/a': a,
      'GET /api/v1/uploads/b': b,
    })
    renderInWorkspace(<UploadsScreen />, 'contractor')

    const rows = await screen.findAllByTestId('upload-row')
    expect(rows.map((row) => row.dataset.fileName)).toEqual([
      'contractor_b.ifc',
      'contractor_a.ifc',
    ])

    const [rowB, rowA] = rows as [HTMLElement, HTMLElement]
    expect(within(rowB).getByTestId('no-review-needed').textContent).toContain('No review needed')
    expect(within(rowB).getByTestId('step-review').dataset.state).toBe('skipped')
    expect(within(rowB).getByTestId('auto-applied').textContent).toBe(
      'Repaired from the library: 41',
    )

    expect(within(rowA).queryByTestId('no-review-needed')).toBeNull()
    expect(within(rowA).getByTestId('step-review').dataset.state).toBe('active')
    expect(within(rowA).getByTestId('upload-status').textContent).toBe('Awaiting review')
  })

  it('shows the upload form only to roles that can upload', async () => {
    stubApi({ [`GET /api/v1/programmes/${PROGRAMME.id}/uploads`]: { uploads: [] } })
    renderInWorkspace(<UploadsScreen />, 'engineer')
    expect(await screen.findByText('No uploads yet.')).toBeInTheDocument()
    expect(screen.queryByTestId('upload-submit')).toBeNull()
  })

  it('shows the schema check warnings of an upload', async () => {
    const a: Upload = {
      ...upload('a', 'draft_schema.ifc', 'done', {}),
      schema_check: {
        file_schema: 'IFC4X3_RC4',
        official_identifier: 'IFC4X3_ADD2',
        supported: true,
        warnings: ['IFC4X3_RC4 is a draft of IFC 4.3; Naseej reads it as IFC4X3_ADD2.'],
      },
    }
    const b: Upload = {
      ...upload('b', 'clean.ifc', 'done', {}),
      schema_check: {
        file_schema: 'IFC4X3_ADD2',
        official_identifier: 'IFC4X3_ADD2',
        supported: true,
        warnings: [],
      },
    }
    stubApi({
      [`GET /api/v1/programmes/${PROGRAMME.id}/uploads`]: { uploads: [a, b] },
      'GET /api/v1/uploads/a': a,
      'GET /api/v1/uploads/b': b,
    })
    renderInWorkspace(<UploadsScreen />, 'contractor')

    const rows = await screen.findAllByTestId('upload-row')
    const rowA = rows.find((row) => row.dataset.fileName === 'draft_schema.ifc')!
    const rowB = rows.find((row) => row.dataset.fileName === 'clean.ifc')!
    expect(within(rowA).getByTestId('schema-warnings').textContent).toBe(
      'Schema check of IFC4X3_RC4IFC4X3_RC4 is a draft of IFC 4.3; Naseej reads it as IFC4X3_ADD2.',
    )
    expect(within(rowB).queryByTestId('schema-warnings')).toBeNull()
  })
})
