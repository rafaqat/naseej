import {
  Box,
  Check,
  CircleX,
  FileUp,
  LoaderCircle,
  Minus,
  SkipForward,
  TriangleAlert,
} from 'lucide-react'
import { useState, type DragEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useCreateUpload, useUpload, useUploads } from '../api/queries'
import type { SchemaCheck, Upload } from '../api/types'
import {
  EmptyState,
  ErrorNote,
  Loading,
  PageHeader,
  buttonClass,
  useFormatters,
} from '../components/ui'
import { pipelineSteps, reviewSkipped, type StepState } from '../domain/pipeline'
import { useWorkspace } from '../session'

export function UploadsScreen() {
  const { t } = useTranslation()
  const { programme, access } = useWorkspace()
  const uploads = useUploads(programme.id)
  const sorted = [...(uploads.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))

  return (
    <>
      <PageHeader title={t('upload.title')} intro={t('upload.intro')} />
      {access.canUpload && <UploadForm programmeId={programme.id} />}
      <h2 className="mb-3 mt-10 text-lg font-bold">{t('upload.listTitle')}</h2>
      {uploads.isPending ? (
        <Loading />
      ) : uploads.isError ? (
        <ErrorNote error={uploads.error} />
      ) : sorted.length === 0 ? (
        <EmptyState title={t('upload.empty')} hint={t('upload.emptyHint')} />
      ) : (
        <ul
          className="divide-y divide-grey-200 rounded-lg border border-grey-200"
          data-testid="upload-list"
        >
          {sorted.map((upload) => (
            <UploadRow key={upload.id} initial={upload} />
          ))}
        </ul>
      )}
    </>
  )
}

function UploadForm({ programmeId }: { programmeId: string }) {
  const { t } = useTranslation()
  const create = useCreateUpload(programmeId)
  const [file, setFile] = useState<File | null>(null)
  const [answerKey, setAnswerKey] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const invalid = file !== null && !file.name.toLowerCase().endsWith('.ifc')

  function onDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    const dropped = event.dataTransfer.files[0]
    if (dropped) setFile(dropped)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!file || invalid) return
    create.mutate(
      { file, answerKey: answerKey ?? undefined },
      {
        onSuccess: () => {
          setFile(null)
          setAnswerKey(null)
          setFormKey((k) => k + 1)
        },
      },
    )
  }

  return (
    <form
      key={formKey}
      onSubmit={submit}
      className="grid gap-4 md:grid-cols-[2fr_1fr_auto] md:items-end"
    >
      <label
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        data-testid="dropzone"
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-8 text-center ${
          dragging ? 'border-ink bg-grey-100' : 'border-grey-300'
        }`}
      >
        <FileUp className="size-6" aria-hidden />
        <span className="font-semibold">{t('upload.dropzone')}</span>
        {file && (
          <span className="text-sm text-grey-600">{t('upload.selected', { name: file.name })}</span>
        )}
        <input
          type="file"
          accept=".ifc"
          className="sr-only"
          data-testid="ifc-input"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">{t('upload.answerKey')}</span>
        <input
          type="file"
          accept=".json,application/json"
          data-testid="answer-key-input"
          className="block w-full text-sm file:me-3 file:rounded file:border file:border-ink file:bg-white file:px-3 file:py-1.5 file:text-sm"
          onChange={(e) => setAnswerKey(e.target.files?.[0] ?? null)}
        />
        <span className="mt-1 block text-sm text-grey-600">{t('upload.answerKeyHint')}</span>
      </label>
      <button
        type="submit"
        className={buttonClass.primary}
        disabled={!file || invalid || create.isPending}
        data-testid="upload-submit"
      >
        {create.isPending ? t('upload.submitting') : t('upload.submit')}
      </button>
      {invalid && (
        <p role="alert" className="text-brand md:col-span-3">
          {t('upload.onlyIfc')}
        </p>
      )}
      {create.isError && (
        <p role="alert" className="text-brand md:col-span-3">
          {t('upload.uploadFailed', { message: create.error.message })}
        </p>
      )}
    </form>
  )
}

const STEP_ICON: Record<StepState, typeof Check> = {
  pending: Minus,
  active: LoaderCircle,
  done: Check,
  skipped: SkipForward,
  failed: CircleX,
}

const STEP_STYLE: Record<StepState, string> = {
  pending: 'border-grey-300 text-grey-600',
  active: 'border-ink bg-ink text-white',
  done: 'border-ink text-ink',
  skipped: 'border-dashed border-grey-600 text-grey-700',
  failed: 'border-brand text-brand',
}

export function PipelineSteps({ upload }: { upload: Pick<Upload, 'status' | 'stats'> }) {
  const { t } = useTranslation()
  return (
    <ol className="flex flex-wrap items-center gap-1" data-testid="pipeline-steps">
      {pipelineSteps(upload).map(({ step, state }) => {
        const Icon = STEP_ICON[state]
        return (
          <li
            key={step}
            data-testid={`step-${step}`}
            data-state={state}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm ${STEP_STYLE[state]}`}
          >
            <Icon className={`size-4 ${state === 'active' ? 'animate-spin' : ''}`} aria-hidden />
            <span>{t(`upload.steps.${step}`)}</span>
            <span className="sr-only">{t(`upload.stepState.${state}`)}</span>
          </li>
        )
      })}
    </ol>
  )
}

function UploadRow({ initial }: { initial: Upload }) {
  const { t } = useTranslation()
  const { date } = useFormatters()
  const upload = useUpload(initial.id, initial).data ?? initial
  const skipped = reviewSkipped(upload)
  const { stats } = upload

  return (
    <li
      className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
      data-testid="upload-row"
      data-upload-id={upload.id}
      data-status={upload.status}
      data-file-name={upload.file_name}
    >
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <bdi dir="ltr" className="font-semibold break-all">
            {upload.file_name}
          </bdi>
          <span className="text-sm text-grey-600">{upload.company.name}</span>
          <span className="text-sm text-grey-600">{date(upload.created_at)}</span>
          {upload.uploaded_by && (
            <span className="text-sm text-grey-600">
              {t('upload.uploadedBy', { name: upload.uploaded_by })}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PipelineSteps upload={upload} />
          <span className="text-sm font-semibold" data-testid="upload-status">
            {t(`upload.status.${upload.status}`)}
          </span>
        </div>
        {skipped && (
          <p
            className="inline-flex items-center gap-1 text-sm font-semibold"
            data-testid="no-review-needed"
          >
            <SkipForward className="size-4 rtl:-scale-x-100" aria-hidden />
            {t('upload.noReviewNeeded')}
            <span className="font-normal text-grey-600">{t('upload.noReviewNeededHint')}</span>
          </p>
        )}
        <div className="flex flex-wrap gap-x-4 text-sm text-grey-600">
          {stats.auto_applied_count !== undefined && (
            <span data-testid="auto-applied">
              {t('upload.autoApplied', { count: stats.auto_applied_count })}
            </span>
          )}
          {!!stats.pending_review_count && (
            <span>{t('upload.pendingReview', { count: stats.pending_review_count })}</span>
          )}
          {stats.elements_changed !== undefined && (
            <span>{t('upload.elementsChanged', { count: stats.elements_changed })}</span>
          )}
        </div>
        {upload.schema_check && <SchemaWarnings check={upload.schema_check} />}
        {upload.status === 'failed' && upload.error && (
          <p role="alert" className="text-brand">
            {t('upload.failed', { error: upload.error })}
          </p>
        )}
      </div>
      {upload.has_repaired_file && (
        <Link
          to={`/uploads/${upload.id}/model`}
          className={buttonClass.secondary}
          data-testid="open-model"
        >
          <Box className="size-4" aria-hidden />
          {t('upload.openModel')}
        </Link>
      )}
    </li>
  )
}

function SchemaWarnings({ check }: { check: SchemaCheck }) {
  const { t } = useTranslation()
  if (check.supported && check.warnings.length === 0) return null
  return (
    <div className="text-sm" data-testid="schema-warnings">
      <p className="inline-flex items-center gap-1 font-semibold">
        <TriangleAlert className="size-4" aria-hidden />
        {t('upload.schemaWarnings', { schema: check.file_schema })}
      </p>
      <ul className="list-disc ps-6">
        {!check.supported && (
          <li>{t('upload.schemaUnsupported', { schema: check.file_schema })}</li>
        )}
        {check.warnings.map((warning, i) => (
          <li key={i}>{warning}</li>
        ))}
      </ul>
    </div>
  )
}
