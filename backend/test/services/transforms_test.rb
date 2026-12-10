require "test_helper"

class TransformsTest < ActiveSupport::TestCase
  setup { load_reference! }

  test "a valid chain comes back with string keys" do
    chain = Transforms.check!([ { name: "split", args: { pattern: "(\\d+)x(\\d+)", group: 1 } }, { name: "parse_number" } ])
    assert_equal [ { "name" => "split", "args" => { "pattern" => "(\\d+)x(\\d+)", "group" => 1 } }, { "name" => "parse_number", "args" => {} } ], chain
  end

  test "rejects names outside the closed list" do
    error = assert_raises(Transforms::Invalid) { Transforms.check!([ { name: "eval", args: { code: "1" } } ]) }
    assert_equal 'unknown transform "eval"', error.message
  end

  test "rejects unit pairs with no known conversion" do
    error = assert_raises(Transforms::Invalid) { Transforms.check!([ { name: "unit", args: { from: "kW", to: "m" } } ]) }
    assert_equal 'unit: no known conversion from "kW" to "m"', error.message
    assert_raises(Transforms::Invalid) { Transforms.check!([ { name: "unit", args: { from: "hp", to: "W" } } ]) }
  end

  test "the unit step must start from the field's explicit unit and end in the target's unit family" do
    concept = Concept.find_by!(uri: "ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity")
    assert_equal [ { "name" => "unit", "args" => { "from" => "kW", "to" => "W" } } ],
      Transforms.check!([ { name: "unit", args: { from: "kW", to: "W" } } ], source_unit: "kW", concept: concept)

    error = assert_raises(Transforms::Invalid) { Transforms.check!([ { name: "unit", args: { from: "kW", to: "W" } } ], source_unit: "BTU/h") }
    assert_equal "unit: source unit is BTU/h, not kW", error.message
    door_width = Concept.find_by!(uri: "ifc4x3:IfcDoor.OverallWidth")
    assert_raises(Transforms::Invalid) { Transforms.check!([ { name: "unit", args: { from: "kW", to: "W" } } ], concept: door_width) }
  end

  test "enum_map values must be allowed values of the target" do
    status = Concept.find_by!(uri: "ifc4x3:Pset_WallCommon.Status")
    error = assert_raises(Transforms::Invalid) { Transforms.check!([ { name: "enum_map", args: { map: { "new" => "BRAND_NEW" } } } ], concept: status) }
    assert_equal "enum_map: BRAND_NEW not allowed for ifc4x3:Pset_WallCommon.Status", error.message
  end

  test "format needs exactly one placeholder" do
    assert_raises(Transforms::Invalid) { Transforms.check!([ { name: "format", args: { template: "EI" } } ]) }
  end
end
