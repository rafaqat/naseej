import type { FragmentsModel, RaycastData } from '@thatopen/fragments'
import * as THREE from 'three'

export type Pickable = Pick<FragmentsModel, 'raycast' | 'getGuidsByLocalIds'>

// A click on the canvas selects the element under the pointer, or clears the selection on a miss.
export async function pickGlobalId(
  model: Pickable,
  view: Omit<RaycastData, 'mouse'>,
  pointer: { clientX: number; clientY: number },
): Promise<string | null> {
  const mouse = new THREE.Vector2(pointer.clientX, pointer.clientY)
  const hit = await model.raycast({ ...view, mouse })
  if (!hit) return null
  const [guid] = await model.getGuidsByLocalIds([hit.localId])
  return guid ?? null
}
