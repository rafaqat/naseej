import { describe, expect, it } from 'vitest'
import { findStyleViolations } from './style-rules'

const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx,css}', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('findStyleViolations', () => {
  it('flags physical direction utilities and small text', () => {
    expect(
      findStyleViolations('<div className="ml-2 pr-4 text-left -right-1 rounded-tl-md text-xs" />'),
    ).toEqual([
      'physical left/right utility (use ms-, me-, ps-, pe-, start-, end-): ml-2',
      'physical left/right utility (use ms-, me-, ps-, pe-, start-, end-): pr-4',
      'physical left/right utility (use ms-, me-, ps-, pe-, start-, end-): -right-1',
      'physical left/right utility (use ms-, me-, ps-, pe-, start-, end-): rounded-tl-md',
      'physical text/float alignment (use text-start, text-end): text-left',
      'text smaller than 14px: text-xs',
    ])
  })

  it('accepts logical utilities', () => {
    expect(
      findStyleViolations('<div className="ms-2 pe-4 text-start end-0 rounded-s-md text-sm" />'),
    ).toEqual([])
  })
})

describe('source files', () => {
  it('scans more than a handful of files', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10)
  })

  it.each(Object.entries(sources))(
    '%s uses only logical properties and text >= 14px',
    (_, source) => {
      expect(findStyleViolations(source)).toEqual([])
    },
  )
})
