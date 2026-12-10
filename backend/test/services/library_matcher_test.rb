require "test_helper"

class LibraryMatcherTest < ActiveSupport::TestCase
  setup do
    load_reference!
    @upload = create_upload
    @upload.update!(source_tool: "revit")
  end

  def field(pset: "Identity Data", prop: "FR_Rating", unit: nil, ifc_class: "IfcDoor", manufacturer: nil)
    UploadFields::Field.new(property_value_id: nil, element_id: nil, global_id: "g", ifc_class: ifc_class, manufacturer: manufacturer,
      pset_name: pset, prop_name: prop, unit: unit, value: "60 min", source: "instance")
  end

  def approved_rule(programme: programmes(:demo), safety_critical: false, **key)
    MappingRule.create!({ source_pset: "Identity Data", source_prop: "FR_Rating", outcome: "keep", status: "approved",
      approved_at: Time.current, programme: programme, safety_critical: safety_critical }.merge(key))
  end

  test "the most specific matching rule wins" do
    general = approved_rule
    for_doors = approved_rule(applies_to_ifc_class: "IfcDoor", source_tool: "revit")
    for_tool = approved_rule(source_tool: "revit")
    matcher = LibraryMatcher.for(@upload)

    assert_equal for_doors, matcher.match(field(ifc_class: "IfcDoor"))
    assert_equal for_tool, matcher.match(field(ifc_class: "IfcWall"))
    assert_not_equal general, matcher.match(field(ifc_class: "IfcWall"))
  end

  test "a programme's own rule beats a global rule of the same specificity" do
    approved_rule(programme: nil)
    own = approved_rule
    assert_equal own, LibraryMatcher.for(@upload).match(field)
  end

  test "units are compared exactly and set keys must match" do
    approved_rule(source_unit: "kW")
    approved_rule(source_tool: "archicad")
    approved_rule(source_manufacturer: "Gulf Cool")
    matcher = LibraryMatcher.for(@upload)

    assert_nil matcher.match(field(unit: nil, manufacturer: "Other Co"))
    assert_not_nil matcher.match(field(unit: "kW"))
    assert_not_nil matcher.match(field(manufacturer: "Gulf Cool"))
  end

  test "an approved safety-critical rule is reused only inside its own programme" do
    approved_rule(programme: programmes(:other), safety_critical: true)
    assert_nil LibraryMatcher.for(@upload).match(field)

    own = approved_rule(safety_critical: true)
    assert_equal own, LibraryMatcher.for(@upload).match(field)
  end

  test "a global safety-critical rule is not reused; a global ordinary rule is" do
    approved_rule(programme: nil, safety_critical: true)
    assert_nil LibraryMatcher.for(@upload).match(field)

    ordinary = approved_rule(programme: nil, source_prop: "Workset", source_pset: "Other")
    assert_equal ordinary, LibraryMatcher.for(@upload).match(field(pset: "Other", prop: "Workset"))
  end

  test "proposed and rejected rules never match" do
    approved_rule.update!(status: "proposed")
    approved_rule.update!(status: "rejected")
    assert_nil LibraryMatcher.for(@upload).match(field)
  end
end
