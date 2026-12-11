import type { RuleSetKind } from '../api/types'

// Programme rules set the score, so they always come first; baseline results are model hygiene.
export const RULE_SET_KINDS: readonly RuleSetKind[] = ['programme', 'baseline']

export function groupByKind<T>(
  items: readonly T[],
  kindOf: (item: T) => RuleSetKind,
): { kind: RuleSetKind; items: T[] }[] {
  return RULE_SET_KINDS.map((kind) => ({
    kind,
    items: items.filter((item) => kindOf(item) === kind),
  })).filter((group) => group.items.length > 0)
}
