import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RuleSet, RuleSetDraft } from '../api/types'
import { PROGRAMME, renderInWorkspace, reply, stubApi } from '../test/render'
import { RulesScreen } from './Rules'

const RULE_SETS = `/api/v1/programmes/${PROGRAMME.id}/rule_sets`
const DRAFT_TEXT = 'Every door needs a fire rating'
const DOOR_SPEC = {
  name: DRAFT_TEXT,
  applicability: 'IfcDoor',
  requirements: ['Pset_DoorCommon.FireRating (IfcLabel) required'],
}

const demoRules: RuleSet = {
  id: 'rs-demo',
  name: 'Demo programme rules',
  kind: 'programme',
  active: true,
  specification_count: 1,
  specifications: [
    {
      name: 'Slabs declare load bearing',
      applicability: 'IfcSlab',
      requirements: ['Pset_SlabCommon.LoadBearing (IfcBoolean) required'],
    },
  ],
  created_at: '2026-12-10T09:00:00Z',
}

const draft: RuleSetDraft = {
  text: DRAFT_TEXT,
  xml: '<ids xmlns="http://standards.buildingsmart.org/IDS"><specifications/></ids>',
  valid: true,
  errors: [],
  specifications: [DOOR_SPEC],
  proposed_by: 'fake',
}

// The rule-set list as the server keeps it: a POST makes the new set the only active one.
function stubRules(routes: Record<string, unknown> = {}) {
  let ruleSets: RuleSet[] = [demoRules]
  const calls = stubApi({
    [`GET ${RULE_SETS}`]: () => ({ rule_sets: ruleSets }),
    [`POST ${RULE_SETS}`]: (request: Request) => {
      const created: RuleSet = {
        id: 'rs-new',
        name: request.headers.get('Content-Type')?.includes('json') ? DRAFT_TEXT : 'Uploaded',
        kind: 'programme',
        active: true,
        specification_count: 1,
        specifications: [DOOR_SPEC],
        created_at: '2026-12-10T11:00:00Z',
      }
      ruleSets = [created, ...ruleSets.map((r) => ({ ...r, active: false }))]
      return reply(201, created)
    },
    ...routes,
  })
  return { calls, user: userEvent.setup() }
}

const activeNames = () =>
  screen
    .getAllByTestId('rule-set')
    .filter((row) => row.dataset.active === 'true')
    .map((row) => row.dataset.name)

afterEach(() => vi.unstubAllGlobals())

describe('RulesScreen', () => {
  it('lists the specifications of the active rule set', async () => {
    stubRules()
    renderInWorkspace(<RulesScreen />, 'engineer')
    const specs = await screen.findByTestId('active-specifications')
    expect(within(specs).getByTestId('specification').textContent).toBe(
      'Slabs declare load bearingApplies to: IfcSlabRequirements:Pset_SlabCommon.LoadBearing (IfcBoolean) required',
    )
    expect(screen.queryByTestId('draft-panel')).toBeNull()
  })

  it('lists each IDS schema error when an uploaded file is not valid', async () => {
    const { user } = stubRules({
      [`POST ${RULE_SETS}`]: reply(422, {
        error: {
          code: 'INVALID_IDS',
          message: 'The IDS file is not valid against IDS 1.0.',
          details: [
            "Element 'specification': Missing child element(s). Expected is ( applicability ).",
            "Element 'ids:info': This element is not expected.",
          ],
        },
      }),
    })
    renderInWorkspace(<RulesScreen />, 'owner')
    await user.upload(
      screen.getByTestId('ids-input'),
      new File(['<ids/>'], 'broken.ids', { type: 'application/xml' }),
    )
    await user.click(screen.getByTestId('ids-submit'))

    const errors = await screen.findByTestId('ids-errors')
    expect(
      within(errors)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      "Element 'specification': Missing child element(s). Expected is ( applicability ).",
      "Element 'ids:info': This element is not expected.",
    ])
    expect(errors.textContent).toContain('does not follow the IDS 1.0 schema')
  })

  it('drafts rules from plain language and makes them the active rules', async () => {
    const { calls, user } = stubRules({
      [`POST ${RULE_SETS}/draft`]: draft,
    })
    renderInWorkspace(<RulesScreen />, 'owner')
    await user.type(screen.getByTestId('draft-text'), DRAFT_TEXT)
    await user.click(screen.getByTestId('draft-submit'))

    const result = await screen.findByTestId('draft-result')
    expect(within(result).getByTestId('draft-validity').textContent).toBe('Valid IDS')
    expect(within(result).getByTestId('specification').textContent).toBe(
      'Every door needs a fire ratingApplies to: IfcDoorRequirements:Pset_DoorCommon.FireRating (IfcLabel) required',
    )
    const xml = within(result).getByTestId('draft-xml')
    expect(xml).not.toHaveAttribute('open')
    expect(within(xml).getByText(draft.xml)).toBeInTheDocument()

    await user.click(within(result).getByTestId('draft-use'))

    expect((await screen.findByTestId('draft-used')).textContent).toBe(
      'The drafted rules are now the active rules.',
    )
    expect(calls.filter((c) => c.method === 'POST').map((c) => [c.path, c.body])).toEqual([
      [`${RULE_SETS}/draft`, { text: DRAFT_TEXT }],
      [RULE_SETS, { xml: draft.xml, name: DRAFT_TEXT }],
    ])
    await waitFor(() => expect(activeNames()).toEqual([DRAFT_TEXT]))
  })

  it('offers no way to use a draft that is not valid IDS', async () => {
    const { user } = stubRules({
      [`POST ${RULE_SETS}/draft`]: {
        ...draft,
        valid: false,
        errors: ["Element 'property': Missing child element(s)."],
      },
    })
    renderInWorkspace(<RulesScreen />, 'owner')
    await user.type(screen.getByTestId('draft-text'), DRAFT_TEXT)
    await user.click(screen.getByTestId('draft-submit'))

    const result = await screen.findByTestId('draft-result')
    expect(within(result).getByTestId('draft-validity').textContent).toBe('Not valid IDS')
    expect(within(result).getByText("Element 'property': Missing child element(s).")).toBeVisible()
    expect(within(result).getByTestId('draft-use')).toBeDisabled()
  })

  it('says plainly when AI drafting is not available', async () => {
    const { user } = stubRules({
      [`POST ${RULE_SETS}/draft`]: reply(503, {
        error: {
          code: 'AI_UNAVAILABLE',
          message: 'Set ANTHROPIC_API_KEY to draft rules from plain language.',
        },
      }),
    })
    renderInWorkspace(<RulesScreen />, 'owner')
    await user.type(screen.getByTestId('draft-text'), 'Every window needs a U-value')
    await user.click(screen.getByTestId('draft-submit'))

    expect((await screen.findByTestId('draft-unavailable')).textContent).toBe(
      'AI drafting is not available.Set ANTHROPIC_API_KEY to draft rules from plain language.',
    )
    expect(screen.queryByTestId('draft-result')).toBeNull()
  })
})
