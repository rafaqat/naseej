import { describe, expect, it } from 'vitest'
import { pipelineSteps, reviewSkipped } from './pipeline'

const states = (status: Parameters<typeof pipelineSteps>[0]['status'], proposed?: number) =>
  pipelineSteps({ status, stats: proposed === undefined ? {} : { proposed_count: proposed } }).map(
    (s) => `${s.step}:${s.state}`,
  )

describe('pipelineSteps', () => {
  it('marks the review step active while awaiting review', () => {
    expect(states('awaiting_review', 7)).toEqual([
      'parse:done',
      'map:done',
      'review:active',
      'repair:pending',
      'check:pending',
    ])
  })

  it('shows review as skipped when mapping proposed nothing', () => {
    expect(states('done', 0)).toEqual([
      'parse:done',
      'map:done',
      'review:skipped',
      'repair:done',
      'check:done',
    ])
  })

  it('shows review as done when proposals were reviewed', () => {
    expect(states('checking', 10)).toEqual([
      'parse:done',
      'map:done',
      'review:done',
      'repair:done',
      'check:active',
    ])
  })

  it('leaves every step pending while queued', () => {
    expect(states('queued')).toEqual([
      'parse:pending',
      'map:pending',
      'review:pending',
      'repair:pending',
      'check:pending',
    ])
  })
})

describe('reviewSkipped', () => {
  it('is false before mapping has finished, even with no proposals counted', () => {
    expect(reviewSkipped({ status: 'mapping', stats: { proposed_count: 0 } })).toBe(false)
    expect(reviewSkipped({ status: 'repairing', stats: { proposed_count: 0 } })).toBe(true)
  })

  it('is false when the proposal count is unknown', () => {
    expect(reviewSkipped({ status: 'done', stats: {} })).toBe(false)
  })
})
