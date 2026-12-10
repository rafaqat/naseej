import { describe, expect, it } from 'vitest'
import { describeChain } from './transforms'

describe('describeChain', () => {
  it('renders the door size split chain from the demo fixtures', () => {
    expect(
      describeChain([
        { name: 'split', args: { pattern: '(\\d+)\\s*[xX]\\s*(\\d+)', group: 1 } },
        { name: 'parse_number', args: {} },
      ]),
    ).toEqual(['split /(\\d+)\\s*[xX]\\s*(\\d+)/ group 1', 'parse_number'])
  })

  it('renders unit, format and enum_map arguments', () => {
    expect(
      describeChain([
        { name: 'unit', args: { from: 'kW', to: 'W' } },
        { name: 'format', args: { template: 'EI{}' } },
        {
          name: 'enum_map',
          args: {
            map: { new: 'NEW', existing: 'EXISTING', demolish: 'DEMOLISH', temporary: 'TEMPORARY' },
          },
        },
      ]),
    ).toEqual([
      'unit kW → W',
      'format "EI{}"',
      'enum_map {new → NEW, existing → EXISTING, demolish → DEMOLISH, …}',
    ])
  })
})
