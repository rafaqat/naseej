import type { ElementSummary } from '../api/types'

type Status = ElementSummary['status']

// SPEC §11: no green; repaired, failing and passing use black, red and grey, always with a label.
export const STATUS_COLOUR: Record<Status, string> = {
  repaired: '#111111',
  failing: '#d7141a',
  passing: '#bdbdbd',
}

export const STATUS_ORDER: Status[] = ['failing', 'repaired', 'passing']

export function globalIdsByStatus(
  elements: Pick<ElementSummary, 'global_id' | 'status'>[],
): Record<Status, string[]> {
  const plan: Record<Status, string[]> = { repaired: [], failing: [], passing: [] }
  for (const element of elements) plan[element.status].push(element.global_id)
  return plan
}
