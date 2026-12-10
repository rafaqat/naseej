import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { pickGlobalId, type Pickable } from './pick'

const view = {
  camera: new THREE.PerspectiveCamera(),
  dom: document.createElement('canvas'),
}

// Local ids 7 and 8 are elements in the model; anything else is empty space.
function fakeModel() {
  const rays: { x: number; y: number }[] = []
  const model: Pickable = {
    raycast: async ({ mouse }) => {
      rays.push({ x: mouse.x, y: mouse.y })
      if (mouse.x === 120) return { localId: 7 } as Awaited<ReturnType<Pickable['raycast']>>
      if (mouse.x === 300) return { localId: 99 } as Awaited<ReturnType<Pickable['raycast']>>
      return null
    },
    getGuidsByLocalIds: async (ids) =>
      ids.map((id) => ({ 7: '2O2Fr$t4X7Zf8NOew3FLOH' })[id] ?? null),
  }
  return { model, rays }
}

describe('pickGlobalId', () => {
  it('returns the GlobalId of the element under the pointer', async () => {
    const { model, rays } = fakeModel()
    expect(await pickGlobalId(model, view, { clientX: 120, clientY: 80 })).toBe(
      '2O2Fr$t4X7Zf8NOew3FLOH',
    )
    expect(rays).toEqual([{ x: 120, y: 80 }])
  })

  it('clears the selection when the ray hits nothing', async () => {
    const { model } = fakeModel()
    expect(await pickGlobalId(model, view, { clientX: 5, clientY: 5 })).toBeNull()
  })

  it('clears the selection when the hit has no GlobalId', async () => {
    const { model } = fakeModel()
    expect(await pickGlobalId(model, view, { clientX: 300, clientY: 5 })).toBeNull()
  })
})
