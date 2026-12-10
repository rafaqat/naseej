import type { Upload, UploadStatus } from '../api/types'

export const PIPELINE_STEPS = ['parse', 'map', 'review', 'repair', 'check'] as const
export type PipelineStep = (typeof PIPELINE_STEPS)[number]
export type StepState = 'pending' | 'active' | 'done' | 'skipped' | 'failed'

// Index of the step each status is working on; PIPELINE_STEPS.length means every step is done.
const ACTIVE_STEP: Record<Exclude<UploadStatus, 'failed'>, number> = {
  queued: -1,
  parsing: 0,
  mapping: 1,
  awaiting_review: 2,
  repairing: 3,
  checking: 4,
  done: PIPELINE_STEPS.length,
}

export function isTerminal(status: UploadStatus): boolean {
  return status === 'done' || status === 'failed'
}

// The API has no status history, so "review was skipped" is inferred: the upload is past the
// review step and mapping proposed nothing for a human.
export function reviewSkipped(upload: Pick<Upload, 'status' | 'stats'>): boolean {
  if (upload.status === 'failed') return false
  return ACTIVE_STEP[upload.status] > 2 && upload.stats.proposed_count === 0
}

export function pipelineSteps(
  upload: Pick<Upload, 'status' | 'stats'>,
): { step: PipelineStep; state: StepState }[] {
  if (upload.status === 'failed') {
    return PIPELINE_STEPS.map((step) => ({ step, state: 'failed' }))
  }
  const active = ACTIVE_STEP[upload.status]
  const skipped = reviewSkipped(upload)
  return PIPELINE_STEPS.map((step, index) => {
    if (index === active) return { step, state: 'active' }
    if (index > active) return { step, state: 'pending' }
    return { step, state: step === 'review' && skipped ? 'skipped' : 'done' }
  })
}
