import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MappingRule } from '../api/types'
import { PROGRAMME, renderInWorkspace, stubApi } from '../test/render'
import { LibraryScreen } from './Library'

function rule(prop: string, safety: boolean): MappingRule {
  return {
    id: `rule-${prop}`,
    source: { source_pset: 'Identity Data', source_prop: prop, source_tool: 'revit' },
    outcome: 'property',
    targets: [
      {
        concept: {
          id: `concept-${prop}`,
          uri: `ifc4x3:Pset_Test.${prop}`,
          label: `Pset_Test.${prop}`,
          source: 'ifc',
          kind: 'property',
          is_extension: false,
          safety_critical: safety,
        },
        transforms: [],
      },
    ],
    status: 'approved',
    confidence: 0.95,
    safety_critical: safety,
    proposed_by: 'ai',
    approved_by: 'Demo engineer',
    approved_at: '2026-12-10T10:00:00Z',
    programme_id: PROGRAMME.id,
    times_applied: 4,
  }
}

function stubLibrary(rules: MappingRule[]) {
  const promoted = new Set<string>()
  const calls = stubApi({
    'GET /api/v1/mapping_rules': (request: Request) => {
      const q = (new URL(request.url).searchParams.get('q') ?? '').toLowerCase()
      return {
        rules: rules
          .filter((r) => r.source.source_prop.toLowerCase().includes(q))
          .map((r) => (promoted.has(r.id) ? { ...r, programme_id: null } : r)),
      }
    },
    'POST /api/v1/mapping_rules/rule-Workset/promote': () => {
      promoted.add('rule-Workset')
      return { ...rules[0], programme_id: null }
    },
  })
  return calls
}

const sourceOf = (row: HTMLElement) => within(row).getAllByText(/^Identity Data\./)[0]!.textContent

afterEach(() => vi.unstubAllGlobals())

describe('LibraryScreen', () => {
  it('searches the approved rules', async () => {
    stubLibrary([rule('Workset', false), rule('FR_Rating', true), rule('Status', false)])
    renderInWorkspace(<LibraryScreen />, 'engineer')
    expect((await screen.findAllByTestId('library-row')).map(sourceOf)).toEqual([
      'Identity Data.Workset',
      'Identity Data.FR_Rating',
      'Identity Data.Status',
    ])

    await userEvent.type(screen.getByTestId('library-search'), 'fr_')

    await waitFor(() =>
      expect(screen.getAllByTestId('library-row').map(sourceOf)).toEqual([
        'Identity Data.FR_Rating',
      ]),
    )
  })

  it('lets an admin promote a rule that is not safety-critical, after confirming', async () => {
    const calls = stubLibrary([rule('Workset', false), rule('FR_Rating', true)])
    renderInWorkspace(<LibraryScreen />, 'admin')
    const [workset, fireRating] = (await screen.findAllByTestId('library-row')) as [
      HTMLElement,
      HTMLElement,
    ]
    expect(within(fireRating).queryByTestId('promote-button')).toBeNull()

    await userEvent.click(within(workset).getByTestId('promote-button'))
    const dialog = screen.getByTestId('confirm-dialog')
    expect(within(dialog).getByText(/Identity Data\.Workset/).textContent).toBe(
      'Every programme then reuses Identity Data.Workset with no human step. You cannot undo this on this screen.',
    )
    await userEvent.click(within(dialog).getByTestId('confirm-button'))

    await waitFor(() => expect(screen.queryByTestId('confirm-dialog')).toBeNull())
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.path)).toEqual([
      '/api/v1/mapping_rules/rule-Workset/promote',
    ])
    const updated = (await screen.findAllByTestId('library-row'))[0]!
    expect((await within(updated).findByTestId('all-programmes')).textContent).toBe(
      'All programmes',
    )
    expect(within(updated).queryByTestId('promote-button')).toBeNull()
  })

  it('sends nothing when the admin cancels the promotion', async () => {
    const calls = stubLibrary([rule('Workset', false)])
    renderInWorkspace(<LibraryScreen />, 'admin')
    await userEvent.click(await screen.findByTestId('promote-button'))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByTestId('confirm-dialog')).toBeNull()
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('shows no promote action to engineers', async () => {
    stubLibrary([rule('Workset', false)])
    renderInWorkspace(<LibraryScreen />, 'engineer')
    await screen.findAllByTestId('library-row')
    expect(screen.queryByTestId('promote-button')).toBeNull()
  })
})
