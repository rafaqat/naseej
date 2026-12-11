import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchUploadFile } from '../api/client'
import type { ElementSummary } from '../api/types'
import { ErrorNote, Loading } from '../components/ui'
import { createIfcScene, type IfcScene } from './scene'
import { classEntries, viewReducer } from './toolbar'
import { ViewerToolbar } from './ViewerToolbar'

type Props = {
  uploadId: string
  elements: Pick<ElementSummary, 'global_id' | 'status' | 'ifc_class'>[]
  selectedGlobalId: string | null
  onSelect: (globalId: string | null) => void
}

type Phase =
  | { name: 'loading' }
  | { name: 'ready'; scene: IfcScene; counts: Record<string, number> }
  | { name: 'error'; error: unknown }

export default function IfcViewer({ uploadId, elements, selectedGlobalId, onSelect }: Props) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [view, dispatch] = useReducer(viewReducer, { kind: 'all' })
  const [visibleClasses, setVisibleClasses] = useState<string[]>([])
  const [sectioning, setSectioning] = useState(false)
  const [planes, setPlanes] = useState(0)
  const pick = useEffectEvent((globalId: string | null) => onSelect(globalId))
  const scene = phase.name === 'ready' ? phase.scene : null

  useEffect(() => {
    const element = container.current
    if (!element) return
    let disposed = false
    const created = createIfcScene(element, { onPick: pick, onPlanes: setPlanes })
    setPhase({ name: 'loading' })
    dispatch({ type: 'showAll' })
    setSectioning(false)
    setPlanes(0)
    fetchUploadFile(uploadId, 'repaired')
      .then((buffer) => (disposed ? undefined : created.load(new Uint8Array(buffer), uploadId)))
      .then((counts) => {
        if (!disposed && counts) setPhase({ name: 'ready', scene: created, counts })
      })
      .catch((error: unknown) => {
        if (!disposed) setPhase({ name: 'error', error })
      })
    return () => {
      disposed = true
      created.dispose()
    }
  }, [uploadId])

  useEffect(() => {
    void scene?.colour(elements)
  }, [scene, elements])

  useEffect(() => {
    void scene?.select(selectedGlobalId)
  }, [scene, selectedGlobalId])

  useEffect(() => {
    if (!scene) return
    let stale = false
    void scene.show(view).then((visible) => {
      if (!stale) setVisibleClasses(visible)
    })
    return () => {
      stale = true
    }
  }, [scene, view])

  useEffect(() => {
    scene?.setSectioning(sectioning)
  }, [scene, sectioning])

  const classes =
    phase.name === 'ready'
      ? classEntries(
          phase.counts,
          elements.map((element) => element.ifc_class),
        )
      : []

  return (
    <div className="flex h-full min-h-96 flex-col overflow-hidden rounded-lg border border-grey-200">
      <ViewerToolbar
        disabled={!scene}
        classes={classes}
        view={view}
        visibleClasses={visibleClasses}
        dispatch={dispatch}
        selectedGlobalId={selectedGlobalId}
        sectioning={sectioning}
        onSectioning={setSectioning}
        planes={planes}
        onDeletePlanes={() => scene?.deletePlanes()}
        onFitModel={() => void scene?.fitModel()}
        onFitSelection={() => void scene?.fitSelection()}
      />
      <div className="relative min-h-0 flex-1">
        <div
          ref={container}
          className="size-full"
          data-testid="ifc-viewer"
          data-view={view.kind}
          data-visible-classes={visibleClasses.join(' ')}
          data-section-planes={planes}
          aria-label={t('model.viewer')}
        />
        {phase.name !== 'ready' && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/90 p-6">
            {phase.name === 'loading' ? (
              <span>
                <Loading />
                <span className="sr-only">{t('model.loadingModel')}</span>
              </span>
            ) : (
              <ErrorNote
                error={new Error(t('model.viewerFailed', { message: String(phase.error) }))}
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
