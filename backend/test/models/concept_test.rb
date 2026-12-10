require "test_helper"

class ConceptTest < ActiveSupport::TestCase
  test "the reference loader upserts and can run twice" do
    first = load_reference!
    assert_equal({ "class" => 6, "predefined_type" => 28, "attribute" => 2, "property" => 12 }, first)
    load_reference!
    assert_equal 48, Concept.count

    ac = Concept.find_by!(uri: "ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity")
    assert_equal %w[IfcUnitaryEquipment IfcUnitaryEquipmentType], ac.applicable_classes
    assert_equal [ "power", "W" ], [ ac.unit_kind, ac.si_unit ]
    assert_equal "IfcUnitaryEquipment / AIRCONDITIONINGUNIT", Concept.find_by!(uri: "ifc4x3:IfcUnitaryEquipment/AIRCONDITIONINGUNIT").label
    assert_nil Concept.find_by(uri: "ifc4x3:IfcDoor/USERDEFINED")
  end

  test "the loader names the missing file and the make target" do
    error = assert_raises(ReferenceLoader::Missing) { ReferenceLoader.new(Rails.root.join("tmp/no-reference")).call }
    assert_match(/pset_index.json not found: run make reference first\z/, error.message)
  end

  test "programme extensions get a urn in the programme namespace, once" do
    programme = programmes(:demo)
    concept = Concept.extension_for!(programme, "Asset Tag")
    assert_equal "urn:programme:#{programme.id}:asset-tag", concept.uri
    assert_equal [ "programme", "CPset_DemoProgramme", "AssetTag" ], [ concept.source, concept.pset_name, concept.prop_name ]
    assert_equal concept, Concept.extension_for!(programme, "asset-tag")
    assert_equal({ transforms: [], kind: "extension", prop_name: "AssetTag", value_type: "IfcLabel" }, concept.repair_target([]))
  end

  test "safety-critical concepts follow config/safety_critical.yml" do
    load_reference!
    flags = %w[ifc4x3:Pset_DoorCommon.FireRating ifc4x3:Pset_DoorCommon.FireExit ifc4x3:Pset_WallCommon.Status
               ifc4x3:IfcDoor.OverallWidth ifc4x3:IfcUnitaryEquipment/AIRCONDITIONINGUNIT ifc4x3:IfcWall/SHEAR]
      .to_h { |uri| [ uri, Concept.find_by!(uri: uri).safety_critical? ] }
    assert_equal({ "ifc4x3:Pset_DoorCommon.FireRating" => true, "ifc4x3:Pset_DoorCommon.FireExit" => true,
                   "ifc4x3:Pset_WallCommon.Status" => false, "ifc4x3:IfcDoor.OverallWidth" => false,
                   "ifc4x3:IfcUnitaryEquipment/AIRCONDITIONINGUNIT" => false, "ifc4x3:IfcWall/SHEAR" => true }, flags)
  end

  test "source tools normalise from the IFC header" do
    assert_equal %w[revit archicad tekla civil3d other],
      [ "Autodesk Revit 2025 (ENU)", "ARCHICAD-64", "Tekla Structures", "AutoCAD Civil 3D", nil ].map { |n| SourceTool.normalise(n) }
  end
end
