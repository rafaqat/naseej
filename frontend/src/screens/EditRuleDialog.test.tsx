import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Concept, Proposal, ReviewGroup } from '../api/types'
import { PROGRAMME, renderInWorkspace, stubApi } from '../test/render'
import { EditRuleDialog } from './EditRuleDialog'

const SIZE_PATTERN = '(\\d+)\\s*[xX]\\s*(\\d+)'

function concept(id: string, label: string): Concept {
  return {
    id,
    uri: `ifc4x3:${label}`,
    label,
    source: 'ifc',
    kind: 'attribute',
    is_extension: false,
    safety_critical: false,
    definition: `${label} of the door leaf.`,
  }
}

const WIDTH = concept('c-width', 'IfcDoor.OverallWidth')
const HEIGHT = concept('c-height', 'IfcDoor.OverallHeight')

const group: ReviewGroup = {
  key: 'Size',
  source: { source_pset: 'Dimensions', source_prop: 'Size', source_tool: 'revit' },
  element_count: 6,
  ifc_classes: ['IfcDoor'],
  upload_ids: [],
  proposals: [],
}

const proposal: Proposal = {
  rank: 1,
  rule: {
    id: 'rule-size',
    source: group.source,
    outcome: 'transform',
    targets: [
      {
        concept: WIDTH,
        transforms: [
          { name: 'split', args: { pattern: SIZE_PATTERN, group: 1 } },
          { name: 'parse_number', args: {} },
        ],
      },
    ],
    status: 'proposed',
    confidence: 0.86,
    safety_critical: false,
    proposed_by: 'ai',
  },
  samples: [],
}

function open() {
  const onClose = vi.fn()
  const calls = stubApi({
    'GET /api/v1/concepts': { concepts: [WIDTH, HEIGHT] },
    'PATCH /api/v1/mapping_rules/rule-size': { ...proposal.rule, proposed_by: 'user' },
  })
  renderInWorkspace(
    <EditRuleDialog
      programmeId={PROGRAMME.id}
      group={group}
      proposal={proposal}
      onClose={onClose}
    />,
    'engineer',
  )
  return { calls, onClose, user: userEvent.setup() }
}

afterEach(() => vi.unstubAllGlobals())

describe('EditRuleDialog', () => {
  it('splits a size field into width and height and sends both chains', async () => {
    const { calls, onClose, user } = open()
    await user.click(screen.getByRole('button', { name: 'Add target' }))
    const second = screen.getAllByTestId('edit-target')[1]!

    await user.type(within(second).getByTestId('concept-search'), 'Overall')
    await user.click(await within(second).findByRole('button', { name: /IfcDoor\.OverallHeight/ }))
    expect(within(second).getByText('Chosen: IfcDoor.OverallHeight')).toBeInTheDocument()

    await user.click(within(second).getByRole('button', { name: 'Add step' }))
    await user.selectOptions(within(second).getByRole('combobox', { name: 'Transform' }), 'split')
    await user.click(within(second).getByRole('textbox', { name: 'pattern' }))
    await user.paste(SIZE_PATTERN)
    await user.type(within(second).getByRole('spinbutton', { name: 'group' }), '2')
    await user.click(within(second).getByRole('button', { name: 'Add step' }))
    const stepNames = within(second).getAllByRole('combobox', { name: 'Transform' })
    await user.selectOptions(stepNames[1]!, 'parse_number')

    await user.click(screen.getByTestId('save-edit'))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      outcome: 'transform',
      targets: [
        {
          concept_id: 'c-width',
          transforms: [
            { name: 'split', args: { pattern: SIZE_PATTERN, group: 1 } },
            { name: 'parse_number', args: {} },
          ],
        },
        {
          concept_id: 'c-height',
          transforms: [
            { name: 'split', args: { pattern: SIZE_PATTERN, group: 2 } },
            { name: 'parse_number', args: {} },
          ],
        },
      ],
    })
  })

  it('replaces a target with a programme extension and drops a removed step', async () => {
    const { calls, user } = open()
    const target = screen.getByTestId('edit-target')
    await user.type(within(target).getByPlaceholderText('Extension name'), 'door-size')
    expect(within(target).getByText('Chosen: door-size')).toBeInTheDocument()
    await user.click(within(target).getAllByRole('button', { name: 'Remove step' })[0]!)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Outcome' }), 'extension')

    await user.click(screen.getByTestId('save-edit'))

    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
        outcome: 'extension',
        targets: [
          { extension_name: 'door-size', transforms: [{ name: 'parse_number', args: {} }] },
        ],
      }),
    )
  })

  it('refuses to save an enum map that is not JSON', async () => {
    const { calls, onClose, user } = open()
    const target = screen.getByTestId('edit-target')
    await user.click(within(target).getByRole('button', { name: 'Add step' }))
    const names = within(target).getAllByRole('combobox', { name: 'Transform' })
    await user.selectOptions(names[2]!, 'enum_map')
    await user.click(within(target).getByRole('textbox', { name: 'map' }))
    await user.paste('{"new": NEW}')

    await user.click(screen.getByTestId('save-edit'))

    expect(screen.getByRole('alert').textContent).toBe('Enter valid JSON for map.')
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
    expect(onClose).not.toHaveBeenCalled()
  })
})
