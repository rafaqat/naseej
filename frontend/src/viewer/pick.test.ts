import type * as OBC from '@thatopen/components'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { pickGlobalId, type Caster, type GuidLookup } from './pick'

const intersection = (extra: object) =>
  ({ distance: 1, point: new THREE.Vector3(), object: new THREE.Object3D(), ...extra }) as Awaited<
    ReturnType<Caster['castRay']>
  >

// Local id 7 in model "upload" is an element with a GlobalId; 99 is an item without one.
const lookup: GuidLookup = {
  modelIdMapToGuids: async (map: OBC.ModelIdMap) =>
    [...(map.upload ?? [])].flatMap((id) => ({ 7: ['2O2Fr$t4X7Zf8NOew3FLOH'] })[id] ?? []),
}

const caster = (hit: Awaited<ReturnType<Caster['castRay']>>): Caster => ({
  castRay: async () => hit,
})

describe('pickGlobalId', () => {
  it('returns the GlobalId of the element under the pointer', async () => {
    const hit = intersection({ localId: 7, fragments: { modelId: 'upload' } })
    expect(await pickGlobalId(caster(hit), lookup)).toBe('2O2Fr$t4X7Zf8NOew3FLOH')
  })

  it('clears the selection when the ray hits nothing', async () => {
    expect(await pickGlobalId(caster(null), lookup)).toBeNull()
  })

  it('clears the selection when the ray hits a non-model object, such as a section plane', async () => {
    expect(await pickGlobalId(caster(intersection({})), lookup)).toBeNull()
  })

  it('clears the selection when the hit has no GlobalId', async () => {
    const hit = intersection({ localId: 99, fragments: { modelId: 'upload' } })
    expect(await pickGlobalId(caster(hit), lookup)).toBeNull()
  })
})
