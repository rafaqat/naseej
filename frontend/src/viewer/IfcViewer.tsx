import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchUploadFile } from '../api/client'
import type { ElementSummary } from '../api/types'
import { ErrorNote, Loading } from '../components/ui'
import { createIfcScene, type IfcScene } from './scene'

type Props = {
  uploadId: string
  elements: Pick<ElementSummary, 'global_id' | 'status'>[]
  selectedGlobalId: string | null
  onSelect: (globalId: string | null) => void
}

type Phase = { name: 'loading' } | { name: 'ready' } | { name: 'error'; error: unknown }

export default function IfcViewer({ uploadId, elements, selectedGlobalId, onSelect }: Props) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const [scene, setScene] = useState<IfcScene | null>(null)
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const pick = useEffectEvent((globalId: string | null) => onSelect(globalId))

  useEffect(() => {
    const element = container.current
    if (!element) return
    let disposed = false
    const created = createIfcScene(element, pick)
    setPhase({ name: 'loading' })
    fetchUploadFile(uploadId, 'repaired')
      .then((buffer) => (disposed ? undefined : created.load(new Uint8Array(buffer), uploadId)))
      .then(() => {
        if (disposed) return
        setScene(created)
        setPhase({ name: 'ready' })
      })
      .catch((error: unknown) => {
        if (!disposed) setPhase({ name: 'error', error })
      })
    return () => {
      disposed = true
      setScene(null)
      created.dispose()
    }
  }, [uploadId])

  useEffect(() => {
    void scene?.colour(elements)
  }, [scene, elements])

  useEffect(() => {
    void scene?.select(selectedGlobalId)
  }, [scene, selectedGlobalId])

  return (
    <div className="relative h-full min-h-96 overflow-hidden rounded-lg border border-grey-200">
      <div
        ref={container}
        className="absolute inset-0"
        data-testid="ifc-viewer"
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
  )
}
