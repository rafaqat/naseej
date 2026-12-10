import { formatValue } from '../components/ui'

type Shape = Record<string, unknown>

const field = (owner: unknown, name: unknown, value: unknown) =>
  `${String(owner)}.${String(name)} = ${formatValue(value)}`

const AFTER: Record<string, (after: Shape) => string> = {
  property: (a) => field(a.pset_name, a.prop_name, a.value),
  extension: (a) => field(a.pset_name, a.prop_name, a.value),
  attribute: (a) => field(a.ifc_class, a.attribute_name, a.value),
  class: (a) =>
    a.predefined_type
      ? `${String(a.ifc_class)} / ${String(a.predefined_type)}`
      : String(a.ifc_class),
}

export function describeBefore(before: Shape): string {
  return field(before.pset_name, before.prop_name, before.value)
}

export function describeAfter(after: Shape): string {
  const describe = AFTER[String(after.kind)]
  return describe ? describe(after) : JSON.stringify(after)
}
