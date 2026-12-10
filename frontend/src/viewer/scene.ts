import * as OBC from '@thatopen/components'
import type { FragmentsModel } from '@thatopen/fragments'
import fragmentsWorkerUrl from '@thatopen/fragments/worker?url'
import * as THREE from 'three'
import type { ElementSummary } from '../api/types'
import { STATUS_COLOUR, STATUS_ORDER, globalIdsByStatus } from './colours'

const DIMMED_OPACITY = 0.15

// web-ifc's wasm is served from our own origin by the Vite plugin in vite.config.ts.
const WEB_IFC_PATH = new URL(`${import.meta.env.BASE_URL}web-ifc/`, window.location.origin).href

export type IfcScene = {
  load(bytes: Uint8Array, name: string): Promise<void>
  colour(elements: Pick<ElementSummary, 'global_id' | 'status'>[]): Promise<void>
  select(globalId: string | null): Promise<void>
  dispose(): void
}

export function createIfcScene(
  container: HTMLElement,
  onPick: (globalId: string | null) => void,
): IfcScene {
  const components = new OBC.Components()
  const world = components
    .get(OBC.Worlds)
    .create<OBC.SimpleScene, OBC.SimpleCamera, OBC.SimpleRenderer>()
  world.scene = new OBC.SimpleScene(components)
  world.scene.setup()
  world.scene.three.background = new THREE.Color('#ffffff')
  world.renderer = new OBC.SimpleRenderer(components, container)
  // The default overlay logo is lime green; SPEC §11 allows no green.
  world.renderer.showLogo = false
  world.camera = new OBC.SimpleCamera(components)
  components.init()

  const fragments = components.get(OBC.FragmentsManager)
  fragments.init(fragmentsWorkerUrl)
  world.camera.controls.addEventListener('update', () => void fragments.core.update())
  fragments.list.onItemSet.add(({ value }) => {
    value.useCamera(world.camera.three)
    world.scene.three.add(value.object)
    void fragments.core.update(true)
  })

  let model: FragmentsModel | null = null

  const localIds = async (globalIds: string[]) =>
    model
      ? (await model.getLocalIdsByGuids(globalIds)).filter((id): id is number => id !== null)
      : []

  const mouse = new THREE.Vector2()
  const onClick = async (event: MouseEvent) => {
    const dom = world.renderer?.three.domElement
    if (!model || !dom) return
    mouse.set(event.clientX, event.clientY)
    const hit = await model.raycast({ camera: world.camera.three, mouse, dom })
    if (!hit) return onPick(null)
    const [guid] = await model.getGuidsByLocalIds([hit.localId])
    onPick(guid ?? null)
  }
  const clickListener = (event: MouseEvent) => void onClick(event)
  container.addEventListener('click', clickListener)

  return {
    async load(bytes, name) {
      const loader = components.get(OBC.IfcLoader)
      await loader.setup({ autoSetWasm: false, wasm: { path: WEB_IFC_PATH, absolute: true } })
      model = await loader.load(bytes, true, name)
      await world.camera.fitToItems()
    },
    async colour(elements) {
      if (!model) return
      const plan = globalIdsByStatus(elements)
      for (const status of STATUS_ORDER) {
        const ids = await localIds(plan[status])
        if (ids.length > 0) await model.setColor(ids, new THREE.Color(STATUS_COLOUR[status]))
      }
      await fragments.core.update(true)
    },
    async select(globalId) {
      if (!model) return
      await model.resetOpacity(undefined)
      const ids = globalId ? await localIds([globalId]) : []
      if (ids.length > 0) {
        await model.setOpacity(undefined, DIMMED_OPACITY)
        await model.resetOpacity(ids)
        await world.camera.fitToItems({ [model.modelId]: new Set(ids) })
      }
      await fragments.core.update(true)
    },
    dispose() {
      container.removeEventListener('click', clickListener)
      model = null
      components.dispose()
    },
  }
}
