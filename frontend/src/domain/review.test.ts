import { describe, expect, it } from 'vitest'
import type { Proposal, ReviewGroup } from '../api/types'
import { alternatives, bulkEligibleCount, isBulkEligible } from './review'

function proposal(overrides: Partial<Proposal['rule']> & { rank?: number } = {}): Proposal {
  const { rank = 1, ...rule } = overrides
  return {
    rank,
    samples: [],
    rule: {
      id: `rule-${rank}-${rule.confidence ?? 0.95}`,
      source: { source_pset: 'Other', source_prop: 'Workset' },
      outcome: 'keep',
      targets: [],
      status: 'proposed',
      confidence: 0.95,
      safety_critical: false,
      proposed_by: 'ai',
      ...rule,
    },
  }
}

function group(key: string, proposals: Proposal[]): ReviewGroup {
  return {
    key,
    source: { source_pset: 'Other', source_prop: key },
    element_count: 1,
    ifc_classes: [],
    upload_ids: [],
    proposals,
  }
}

describe('isBulkEligible', () => {
  it('accepts a rank-1, non-safety-critical proposal at 0.9 or above', () => {
    expect(isBulkEligible(proposal({ confidence: 0.9 }))).toBe(true)
  })

  it('rejects safety-critical proposals whatever the confidence', () => {
    expect(isBulkEligible(proposal({ confidence: 0.99, safety_critical: true }))).toBe(false)
  })

  it('rejects low confidence, no_match and alternatives', () => {
    expect(isBulkEligible(proposal({ confidence: 0.88 }))).toBe(false)
    expect(isBulkEligible(proposal({ outcome: 'no_match' }))).toBe(false)
    expect(isBulkEligible(proposal({ rank: 2 }))).toBe(false)
  })
})

describe('bulkEligibleCount', () => {
  it('counts the demo groups that bulk approve would take', () => {
    const groups = [
      group('Workset', [proposal({ confidence: 0.97 })]),
      group('Cooling_kW_Mfr', [
        proposal({ confidence: 0.93, outcome: 'property' }),
        proposal({ rank: 2, confidence: 0.31, outcome: 'property' }),
      ]),
      group('FR_Rating', [proposal({ confidence: 0.9, safety_critical: true })]),
      group('Size', [proposal({ confidence: 0.86, outcome: 'transform' })]),
    ]
    expect(bulkEligibleCount(groups)).toBe(2)
  })
})

describe('alternatives', () => {
  it('returns the other ranks in rank order', () => {
    const g = group('Cooling_kW_Mfr', [
      proposal({ rank: 3, confidence: 0.2 }),
      proposal({ rank: 1, confidence: 0.93 }),
      proposal({ rank: 2, confidence: 0.31 }),
    ])
    expect(alternatives(g).map((p) => p.rank)).toEqual([2, 3])
  })
})
