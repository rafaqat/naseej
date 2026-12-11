// Categories are the upper-case IFC entity names the fragments model reports, e.g. IFCDOOR.
export type ClassEntry = { category: string; label: string; count: number }

// AC units and doors are what the demo shows most, so the toolbar keeps them one click away.
export const QUICK_CLASSES = [
  { category: 'IFCUNITARYEQUIPMENT', key: 'acUnits' },
  { category: 'IFCDOOR', key: 'doors' },
] as const

export function classEntries(
  counts: Record<string, number>,
  knownClasses: Iterable<string>,
): ClassEntry[] {
  const spelling = new Map<string, string>()
  for (const name of knownClasses) spelling.set(name.toUpperCase(), name)
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([category, count]) => ({ category, label: spelling.get(category) ?? category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
}

export type ViewState =
  | { kind: 'all' }
  | { kind: 'hidden'; categories: readonly string[] }
  | { kind: 'isolated'; globalId: string }

export type ViewAction =
  | { type: 'showAll' }
  | { type: 'showOnly'; category: string; all: readonly string[] }
  | { type: 'toggleClass'; category: string }
  | { type: 'isolate'; globalId: string }

function hiding(categories: Iterable<string>): ViewState {
  const sorted = [...new Set(categories)].sort()
  return sorted.length === 0 ? { kind: 'all' } : { kind: 'hidden', categories: sorted }
}

export function viewReducer(state: ViewState, action: ViewAction): ViewState {
  switch (action.type) {
    case 'showAll':
      return { kind: 'all' }
    case 'isolate':
      return { kind: 'isolated', globalId: action.globalId }
    case 'showOnly':
      return hiding(action.all.filter((category) => category !== action.category))
    case 'toggleClass': {
      const hidden = new Set(state.kind === 'hidden' ? state.categories : [])
      if (!hidden.delete(action.category)) hidden.add(action.category)
      return hiding(hidden)
    }
  }
}

export function isHidden(state: ViewState, category: string): boolean {
  return state.kind === 'hidden' && state.categories.includes(category)
}

export function isOnly(state: ViewState, category: string, all: readonly string[]): boolean {
  return (
    state.kind === 'hidden' &&
    !state.categories.includes(category) &&
    all.every((other) => other === category || state.categories.includes(other))
  )
}
