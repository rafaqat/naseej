import { describe, expect, it } from 'vitest'
import { classEntries, isOnly, viewReducer, type ViewState } from './toolbar'

describe('classEntries', () => {
  it('lists every class with its count, largest first, in the IFC spelling the API uses', () => {
    expect(
      classEntries({ IFCWALL: 8, IFCDOOR: 6, IFCUNITARYEQUIPMENT: 4, IFCSLAB: 2, IFCSPACE: 6 }, [
        'IfcWall',
        'IfcDoor',
        'IfcUnitaryEquipment',
        'IfcSlab',
      ]),
    ).toEqual([
      { category: 'IFCWALL', label: 'IfcWall', count: 8 },
      { category: 'IFCDOOR', label: 'IfcDoor', count: 6 },
      { category: 'IFCSPACE', label: 'IFCSPACE', count: 6 },
      { category: 'IFCUNITARYEQUIPMENT', label: 'IfcUnitaryEquipment', count: 4 },
      { category: 'IFCSLAB', label: 'IfcSlab', count: 2 },
    ])
  })

  it('drops classes without items', () => {
    expect(classEntries({ IFCWALL: 0 }, [])).toEqual([])
  })
})

const ALL = ['IFCDOOR', 'IFCSLAB', 'IFCWALL']

describe('viewReducer', () => {
  it('shows only one class by hiding every other class', () => {
    const state = viewReducer({ kind: 'all' }, { type: 'showOnly', category: 'IFCDOOR', all: ALL })
    expect(state).toEqual({ kind: 'hidden', categories: ['IFCSLAB', 'IFCWALL'] })
    expect(isOnly(state, 'IFCDOOR', ALL)).toBe(true)
    expect(isOnly(state, 'IFCWALL', ALL)).toBe(false)
  })

  it('hides and shows a class, and returns to everything when nothing is hidden', () => {
    const hidden = viewReducer({ kind: 'all' }, { type: 'toggleClass', category: 'IFCWALL' })
    expect(hidden).toEqual({ kind: 'hidden', categories: ['IFCWALL'] })
    const both = viewReducer(hidden, { type: 'toggleClass', category: 'IFCDOOR' })
    expect(both).toEqual({ kind: 'hidden', categories: ['IFCDOOR', 'IFCWALL'] })
    const back = viewReducer(viewReducer(both, { type: 'toggleClass', category: 'IFCDOOR' }), {
      type: 'toggleClass',
      category: 'IFCWALL',
    })
    expect(back).toEqual({ kind: 'all' })
  })

  it('isolates an element and resets to everything', () => {
    const isolated = viewReducer(
      { kind: 'hidden', categories: ['IFCWALL'] },
      { type: 'isolate', globalId: '2TNeFctqiSrjMULscxz6bD' },
    )
    expect(isolated).toEqual({ kind: 'isolated', globalId: '2TNeFctqiSrjMULscxz6bD' })
    expect(viewReducer(isolated, { type: 'showAll' })).toEqual({ kind: 'all' })
  })

  it('leaves isolation when a class is hidden', () => {
    const isolated: ViewState = { kind: 'isolated', globalId: 'x' }
    expect(viewReducer(isolated, { type: 'toggleClass', category: 'IFCSLAB' })).toEqual({
      kind: 'hidden',
      categories: ['IFCSLAB'],
    })
  })
})
