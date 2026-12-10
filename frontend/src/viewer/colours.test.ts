import { describe, expect, it } from 'vitest'
import { globalIdsByStatus } from './colours'

describe('globalIdsByStatus', () => {
  it('buckets GlobalIds by element status', () => {
    expect(
      globalIdsByStatus([
        { global_id: 'door-1', status: 'repaired' },
        { global_id: 'proxy-1', status: 'failing' },
        { global_id: 'wall-1', status: 'passing' },
        { global_id: 'door-2', status: 'repaired' },
      ]),
    ).toEqual({ repaired: ['door-1', 'door-2'], failing: ['proxy-1'], passing: ['wall-1'] })
  })
})
