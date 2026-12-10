require "test_helper"

class CandidateFinderTest < ActiveSupport::TestCase
  setup { load_reference! }

  def group(prop, classes, samples: [])
    ProposalGroup.new(id: "g1", source_tool: "revit", source_pset: "Custom", source_prop: prop, source_unit: nil,
      ifc_classes: classes, samples: samples, element_count: 1)
  end

  test "door fields get door properties, door attributes and door types, not wall or AC properties" do
    uris = CandidateFinder.call(group("FR_Rating", [ "IfcDoor" ]), programmes(:demo)).map(&:uri)

    assert_equal "ifc4x3:Pset_DoorCommon.FireRating", uris.first
    assert_includes uris, "ifc4x3:IfcDoor.OverallWidth"
    assert_includes uris, "ifc4x3:Pset_ManufacturerTypeInformation.Manufacturer", "applies to IfcElement, a supertype of IfcDoor"
    assert_includes uris, "ifc4x3:IfcDoor/DOOR"
    assert_empty uris.grep(/Pset_WallCommon|AirConditioningUnit|IfcDoorType\z/)
    assert_equal 12, uris.size, "6 door properties and attributes plus IfcDoor and its 5 predefined types"
  end

  test "proxy fields are not filtered by class and include class and predefined-type candidates" do
    uris = CandidateFinder.call(group("Family", [ "IfcBuildingElementProxy" ], samples: [ "Split AC 35kW" ]), programmes(:demo)).map(&:uri)

    assert_equal 20, uris.size
    assert_includes uris, "ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity"
    assert_equal 6, uris.count { |u| u.match?(%r{\Aifc4x3:Ifc\w+(/\w+)?\z}) }
  end

  test "cooling fields rank the cooling capacity properties first" do
    uris = CandidateFinder.call(group("Cooling_kW_Mfr", [ "IfcBuildingElementProxy" ]), programmes(:demo)).map(&:uri)
    assert_equal %w[LatentCoolingCapacity SensibleCoolingCapacity], uris.first(2).map { |u| u.split(".").last }.sort
  end
end
