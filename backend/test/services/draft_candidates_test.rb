require "test_helper"

class DraftCandidatesTest < ActiveSupport::TestCase
  setup { load_reference! }

  test "a door rule gets IfcDoor, its predefined types, and door properties ranked by the words in the text" do
    candidates = DraftCandidates.call("Every door needs a fire rating", programmes(:demo))

    assert_equal "IfcDoor", candidates[:entities].first.name
    assert_equal "ifc4x3:Pset_DoorCommon.FireRating", candidates[:properties].first.uri
    assert_includes candidates[:predefined_types].map(&:label), "IfcDoor / DOOR"
    assert_includes candidates[:attributes].map(&:label), "IfcDoor.OverallWidth"
  end

  test "a wall rule gets IfcWall first and load-bearing properties at the top" do
    candidates = DraftCandidates.call("External walls must say whether they are load bearing", programmes(:demo))

    assert_equal "IfcWall", candidates[:entities].first.name
    assert_equal [ "LoadBearing", "LoadBearing" ], candidates[:properties].first(2).map(&:prop_name)
    assert_includes candidates[:properties].map(&:label), "Pset_WallCommon.IsExternal"
  end

  test "programme extension concepts are candidates in their own programme only" do
    Concept.extension_for!(programmes(:demo), "asset-tag")

    assert_includes DraftCandidates.call("AC units need an asset tag", programmes(:demo))[:properties].map(&:label), "DemoProgramme.AssetTag"
    assert_not_includes DraftCandidates.call("AC units need an asset tag", programmes(:other))[:properties].map(&:label), "DemoProgramme.AssetTag"
  end
end
