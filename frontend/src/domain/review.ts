import type { MappingRule, Proposal, ReviewGroup } from '../api/types'

export const BULK_MIN_CONFIDENCE = 0.9

// Mirrors the server's bulk_approve filter so the button can say how many rules it will approve.
export function isBulkEligible(proposal: Proposal): boolean {
  const { rule } = proposal
  return (
    proposal.rank === 1 &&
    rule.status === 'proposed' &&
    rule.confidence >= BULK_MIN_CONFIDENCE &&
    !rule.safety_critical &&
    rule.outcome !== 'no_match'
  )
}

export function primaryProposal(group: ReviewGroup): Proposal | undefined {
  return [...group.proposals].sort((a, b) => a.rank - b.rank)[0]
}

export function alternatives(group: ReviewGroup): Proposal[] {
  const primary = primaryProposal(group)
  return group.proposals.filter((p) => p !== primary).sort((a, b) => a.rank - b.rank)
}

export function approvedRule(group: ReviewGroup): MappingRule | undefined {
  return group.proposals.find((p) => p.rule.status === 'approved')?.rule
}

export function isSafetyCritical(group: ReviewGroup): boolean {
  return group.proposals.some((p) => p.rule.safety_critical)
}

export function bulkEligibleCount(groups: ReviewGroup[]): number {
  return groups.filter((g) => !approvedRule(g) && g.proposals.some(isBulkEligible)).length
}
