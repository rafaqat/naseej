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

  test "without concept embeddings, ranking stays lexical and the worker is not asked to embed" do
    uris = CandidateFinder.call(group("Kuehlleistung", [ "IfcBuildingElementProxy" ]), programmes(:demo)).map(&:uri)

    assert_not_equal "ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity", uris.first
    assert_empty @worker.requests[:embed]
  end

  test "with concept embeddings, the definition nearest the group's text ranks first, and the text is embedded once" do
    sensible = Concept.find_by!(uri: "ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity")
    sensible.update!(embedding: FakeWorker.axis(0))
    Concept.find_by!(uri: "ifc4x3:Pset_DoorCommon.FireRating").update!(embedding: FakeWorker.axis(1))
    @worker.embeddings["Mechanical Kuehlleistung 35"] = FakeWorker.axis(0)
    kuehl = ProposalGroup.new(id: "g1", source_tool: "revit", source_pset: "Mechanical", source_prop: "Kuehlleistung", source_unit: nil,
      ifc_classes: [ "IfcBuildingElementProxy" ], samples: [ 35 ], element_count: 1)

    2.times { assert_equal sensible.uri, CandidateFinder.call(kuehl, programmes(:demo)).first.uri }
    assert_equal [ [ "Mechanical Kuehlleistung 35" ] ], @worker.requests[:embed]
  end

  test "when the worker cannot embed, ranking falls back to lexical" do
    Concept.find_by!(uri: "ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity").update!(embedding: FakeWorker.axis(0))
    @worker.embed_error = Worker::Error.new("worker /embed returned 404: Not Found", status: 404)

    assert_equal %w[LatentCoolingCapacity SensibleCoolingCapacity],
      CandidateFinder.call(group("Cooling_kW_Mfr", [ "IfcBuildingElementProxy" ]), programmes(:demo)).first(2).map { |c| c.uri.split(".").last }.sort
    assert_equal 1, @worker.requests[:embed].size
  end
end
