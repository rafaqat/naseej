import type * as OBC from '@thatopen/components'
import type * as THREE from 'three'

export type Caster = Pick<OBC.SimpleRaycaster, 'castRay'>
export type GuidLookup = Pick<OBC.FragmentsManager, 'modelIdMapToGuids'>

// A fragments hit carries localId and its model, which three's Intersection type does not declare.
type FragmentsHit = { localId?: unknown; fragments?: { modelId?: unknown } | null }

// A click on the canvas selects the element under the pointer, or clears the selection on a miss.
export async function pickGlobalId(caster: Caster, lookup: GuidLookup): Promise<string | null> {
  const hit = (await caster.castRay()) as (THREE.Intersection & FragmentsHit) | null
  const localId = hit?.localId
  const modelId = hit?.fragments?.modelId
  if (typeof localId !== 'number' || typeof modelId !== 'string') return null
  const [guid] = await lookup.modelIdMapToGuids({ [modelId]: new Set([localId]) })
  return guid ?? null
}
