import type { Transform } from '../api/types'

type TransformName = Transform['name']
type ArgKind = 'text' | 'number' | 'json'

export const TRANSFORM_ARGS: Record<TransformName, { name: string; kind: ArgKind }[]> = {
  trim: [],
  parse_number: [],
  parse_bool: [],
  unit: [
    { name: 'from', kind: 'text' },
    { name: 'to', kind: 'text' },
  ],
  enum_map: [
    { name: 'map', kind: 'json' },
    { name: 'default', kind: 'text' },
  ],
  split: [
    { name: 'pattern', kind: 'text' },
    { name: 'group', kind: 'number' },
  ],
  match: [{ name: 'pattern', kind: 'text' }],
  format: [{ name: 'template', kind: 'text' }],
}

export const TRANSFORM_NAMES = Object.keys(TRANSFORM_ARGS) as TransformName[]

const str = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value))

function describeMap(map: unknown): string {
  if (typeof map !== 'object' || map === null) return str(map)
  const pairs = Object.entries(map).map(([from, to]) => `${from} → ${str(to)}`)
  return pairs.length > 3 ? `${pairs.slice(0, 3).join(', ')}, …` : pairs.join(', ')
}

// Transform names and arguments are code identifiers, so they stay untranslated.
export function describeTransform({ name, args }: Transform): string {
  const a = args as Record<string, unknown>
  switch (name) {
    case 'unit':
      return `unit ${str(a.from)} → ${str(a.to)}`
    case 'split':
      return `split /${str(a.pattern)}/ group ${str(a.group)}`
    case 'match':
      return `match /${str(a.pattern)}/`
    case 'format':
      return `format "${str(a.template)}"`
    case 'enum_map':
      return `enum_map {${describeMap(a.map)}}${a.default === undefined ? '' : ` default ${str(a.default)}`}`
    default:
      return name
  }
}

export function describeChain(transforms: Transform[]): string[] {
  return transforms.map(describeTransform)
}
