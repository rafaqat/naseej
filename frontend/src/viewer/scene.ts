import * as OBC from '@thatopen/components'
import * as OBF from '@thatopen/components-front'
import * as FRAGS from '@thatopen/fragments'
import fragmentsWorkerUrl from '@thatopen/fragments/worker?url'
import * as THREE from 'three'
import type { ElementSummary } from '../api/types'
import { STATUS_COLOUR, STATUS_ORDER, VIEWER_COLOUR, globalIdsByStatus } from './colours'
import { pickGlobalId } from './pick'
import type { ViewState } from './toolbar'

// web-ifc's wasm is served from our own origin by the Vite plugin in vite.config.ts.
const WEB_IFC_PATH = new URL(`${import.meta.env.BASE_URL}web-ifc/`, window.location.origin).href

const SELECT = 'select'
const CATEGORIES = 'Categories'
// A pointer that travels further than this between press and release was orbiting, not picking.
const CLICK_TOLERANCE_PX = 5

type Status = ElementSummary['status']
const statusStyle = (status: Status) => `status-${status}`

// Recolours the element but keeps the rest of its material, as fragments' own setColor does.
const paint = (colour: string): OBF.HighlightStyle => ({
  color: new THREE.Color(colour),
  renderedFaces: FRAGS.RenderedFaces.ONE,
  opacity: 1,
  transparent: false,
  preserveOriginalMaterial: true,
  _explicitProps: ['color', 'opacity', 'transparent'],
})

export type SceneEvents = {
  onPick(globalId: string | null): void
  onPlanes(count: number): void
}

export type IfcScene = {
  /** Resolves to the number of items per IFC class (upper case, e.g. IFCDOOR). */
  load(bytes: Uint8Array, name: string): Promise<Record<string, number>>
  colour(elements: Pick<ElementSummary, 'global_id' | 'status'>[]): Promise<void>
  select(globalId: string | null): Promise<void>
  /** Resolves to the classes that still have a visible item. */
  show(view: ViewState): Promise<string[]>
  setSectioning(enabled: boolean): void
  deletePlanes(): void
  fitModel(): Promise<void>
  fitSelection(): Promise<void>
  dispose(): void
}

export function createIfcScene(container: HTMLElement, events: SceneEvents): IfcScene {
  const components = new OBC.Components()
  const world = components
    .get(OBC.Worlds)
    .create<OBC.SimpleScene, OBC.SimpleCamera, OBF.PostproductionRenderer>()
  world.scene = new OBC.SimpleScene(components)
  world.scene.setup()
  world.scene.three.background = new THREE.Color(VIEWER_COLOUR.background)
  world.renderer = new OBF.PostproductionRenderer(components, container)
  // The default overlay logo is lime green; SPEC §11 allows no green.
  world.renderer.showLogo = false
  world.camera = new OBC.SimpleCamera(components)
  components.init()
  // The outline of the selection is a postproduction pass.
  world.renderer.postproduction.enabled = true

  const fragments = components.get(OBC.FragmentsManager)
  fragments.init(fragmentsWorkerUrl)
  world.camera.controls.addEventListener('update', () => void fragments.core.update())
  fragments.list.onItemSet.add(({ value }) => {
    value.useCamera(world.camera.three)
    world.scene.three.add(value.object)
    void fragments.core.update(true)
  })

  const highlighter = components.get(OBF.Highlighter)
  highlighter.setup({
    world,
    autoHighlightOnClick: false,
    selectMaterialDefinition: paint(VIEWER_COLOUR.selection),
  })
  for (const status of STATUS_ORDER)
    highlighter.styles.set(statusStyle(status), paint(STATUS_COLOUR[status]))

  const outliner = components.get(OBF.Outliner)
  outliner.world = world
  outliner.color = new THREE.Color(VIEWER_COLOUR.outline)
  outliner.fillColor = new THREE.Color(VIEWER_COLOUR.outline)
  outliner.fillOpacity = 0
  outliner.thickness = 3
  outliner.enabled = true
  outliner.styles.add(SELECT)

  const clipper = components.get(OBC.Clipper)
  clipper.setup({ color: new THREE.Color(VIEWER_COLOUR.plane), opacity: 0.2 })
  clipper.onAfterCreate.add((plane) => {
    plane.controls.setColors(
      VIEWER_COLOUR.gizmo,
      VIEWER_COLOUR.gizmo,
      VIEWER_COLOUR.gizmo,
      VIEWER_COLOUR.gizmoActive,
    )
    events.onPlanes(clipper.list.size)
  })
  clipper.onAfterDelete.add(() => events.onPlanes(clipper.list.size))

  const caster = components.get(OBC.Raycasters).get(world)
  const hider = components.get(OBC.Hider)
  const classes = new Map<string, OBC.ModelIdMap>()
  let model: FRAGS.FragmentsModel | null = null
  let selected: OBC.ModelIdMap = {}
  // A pick already shows the element under the pointer, so only selections made elsewhere fly to it.
  let picked: string | null = null

  let pressedAt: { x: number; y: number } | null = null
  const onPointerDown = (event: PointerEvent) => {
    pressedAt = { x: event.clientX, y: event.clientY }
  }
  const onClick = (event: MouseEvent) => {
    if (!model || !pressedAt) return
    const travel = Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y)
    if (travel > CLICK_TOLERANCE_PX) return
    void pickGlobalId(caster, fragments).then((globalId) => {
      picked = globalId
      events.onPick(globalId)
    })
  }
  const onDoubleClick = () => {
    if (model && clipper.enabled) void clipper.create(world)
  }
  container.addEventListener('pointerdown', onPointerDown)
  container.addEventListener('click', onClick)
  container.addEventListener('dblclick', onDoubleClick)

  const visibleClasses = async () => {
    if (!model) return []
    const visible = new Set(await model.getItemsByVisibility(true))
    const ids = (map: OBC.ModelIdMap) => [...(map[model?.modelId ?? ''] ?? [])]
    return [...classes]
      .filter(([, map]) => ids(map).some((id) => visible.has(id)))
      .map(([category]) => category)
      .sort()
  }

  return {
    async load(bytes, name) {
      const loader = components.get(OBC.IfcLoader)
      await loader.setup({ autoSetWasm: false, wasm: { path: WEB_IFC_PATH, absolute: true } })
      model = await loader.load(bytes, true, name)
      await world.camera.fitToItems()

      const classifier = components.get(OBC.Classifier)
      await classifier.byCategory({ classificationName: CATEGORIES })
      const counts: Record<string, number> = {}
      for (const [category, group] of classifier.list.get(CATEGORIES) ?? []) {
        const map = await group.get()
        classes.set(category, map)
        counts[category] = Object.values(map).reduce((sum, ids) => sum + ids.size, 0)
      }
      return counts
    },
    async colour(elements) {
      const plan = globalIdsByStatus(elements)
      for (const status of STATUS_ORDER) {
        const map = await fragments.guidsToModelIdMap(plan[status])
        await highlighter.highlightByID(statusStyle(status), map, true, false)
      }
    },
    async select(globalId) {
      if (!model) return
      const map = globalId ? await fragments.guidsToModelIdMap([globalId]) : {}
      if (OBC.ModelIdMapUtils.isEqual(map, selected)) return
      selected = map
      if (OBC.ModelIdMapUtils.isEmpty(map)) {
        await highlighter.clear(SELECT)
        return
      }
      const fly = globalId !== picked
      picked = null
      await highlighter.highlightByID(SELECT, map, true, false)
      if (fly) await world.camera.fitToItems(map)
    },
    async show(view) {
      if (!model) return []
      if (view.kind === 'isolated') {
        await hider.isolate(await fragments.guidsToModelIdMap([view.globalId]))
      } else {
        await hider.set(true)
        if (view.kind === 'hidden') {
          const hidden = view.categories.map((category) => classes.get(category) ?? {})
          await hider.set(false, OBC.ModelIdMapUtils.join(hidden))
        }
      }
      return visibleClasses()
    },
    setSectioning(enabled) {
      clipper.enabled = enabled
    },
    deletePlanes() {
      clipper.deleteAll()
    },
    async fitModel() {
      await world.camera.fitToItems()
    },
    async fitSelection() {
      if (!OBC.ModelIdMapUtils.isEmpty(selected)) await world.camera.fitToItems(selected)
    },
    dispose() {
      container.removeEventListener('pointerdown', onPointerDown)
      container.removeEventListener('click', onClick)
      container.removeEventListener('dblclick', onDoubleClick)
      model = null
      components.dispose()
    },
  }
}
