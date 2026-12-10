import { describe, expect, it } from 'vitest'
import { describeAfter, describeBefore } from './applications'

describe('mapping application text', () => {
  it('names the source field and its value', () => {
    expect(
      describeBefore({ pset_name: 'Mechanical', prop_name: 'Cooling_kW_Mfr', value: 35 }),
    ).toBe('Mechanical.Cooling_kW_Mfr = 35')
  })

  it('names each target kind the worker writes', () => {
    expect(
      describeAfter({
        kind: 'property',
        pset_name: 'Pset_UnitaryEquipmentTypeAirConditioningUnit',
        prop_name: 'SensibleCoolingCapacity',
        value: 35000,
      }),
    ).toBe('Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity = 35000')
    expect(
      describeAfter({
        kind: 'attribute',
        ifc_class: 'IfcDoor',
        attribute_name: 'OverallWidth',
        value: 900,
      }),
    ).toBe('IfcDoor.OverallWidth = 900')
    expect(
      describeAfter({
        kind: 'class',
        ifc_class: 'IfcUnitaryEquipment',
        predefined_type: 'AIRCONDITIONINGUNIT',
      }),
    ).toBe('IfcUnitaryEquipment / AIRCONDITIONINGUNIT')
    expect(
      describeAfter({
        kind: 'extension',
        pset_name: 'CPset_DemoProgramme',
        prop_name: 'AssetTag',
        value: 'NEOM-AC-0001',
      }),
    ).toBe('CPset_DemoProgramme.AssetTag = NEOM-AC-0001')
  })

  it('falls back to JSON for a shape it does not know', () => {
    expect(describeAfter({ kind: 'other', x: 1 })).toBe('{"kind":"other","x":1}')
  })
})
