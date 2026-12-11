require "test_helper"

class RuleSetsTest < ActionDispatch::IntegrationTest
  IDS = '<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:specifications>' \
        '<ids:specification name="Doors have a fire rating"/></ids:specifications></ids:ids>'.freeze

  def ids_file(body = IDS, name = "rules.ids")
    Rack::Test::UploadedFile.new(StringIO.new(body), "application/xml", original_filename: name)
  end

  setup { sign_in_as users(:owner) }

  test "an uploaded IDS is checked by the worker and its specifications are kept" do
    post api_v1_programme_rule_sets_path(programmes(:demo)), params: { file: ids_file }

    assert_response :created
    assert_schema("RuleSet", json)
    assert_equal [ "rules", 1, [ { "name" => "Doors have a fire rating", "applicability" => "IfcDoor", "requirements" => [] } ] ],
      json.values_at("name", "specification_count", "specifications")
    assert_equal [ IDS ], @worker.requests[:ids_check]
  end

  test "an invalid IDS returns 422 with each schema error in details, and nothing is saved" do
    assert_no_difference -> { RuleSet.count } do
      post api_v1_programme_rule_sets_path(programmes(:demo)), params: { file: ids_file("<html/>") }
    end

    assert_response :unprocessable_entity
    assert_schema("Error", json)
    assert_equal "invalid_ids", json.dig("error", "code")
    assert_equal [ "1:0: Element 'html': No matching global declaration available for the validation root." ], json.dig("error", "details")
  end

  test "an unreachable worker returns 503 and saves nothing" do
    def @worker.ids_check(_xml) = raise(Worker::Unavailable.new("worker /ids/check unreachable", code: "worker_unavailable"))
    assert_no_difference -> { RuleSet.count } do
      post api_v1_programme_rule_sets_path(programmes(:demo)), params: { file: ids_file }
    end
    assert_equal [ 503, "worker_unavailable" ], [ response.status, json.dig("error", "code") ]
  end

  test "a recorded plain-language rule becomes a validated draft, and posting its xml saves it" do
    post draft_api_v1_programme_rule_sets_path(programmes(:demo)), params: { text: "  every door needs a FIRE rating. " }, as: :json

    assert_response :ok
    assert_schema("RuleSetDraft", json)
    assert_equal [ true, [], "fake" ], json.values_at("valid", "errors", "proposed_by")
    assert_equal [ { "name" => "Every door needs a fire rating", "applicability" => "IfcDoor",
                     "requirements" => [ "Pset_DoorCommon.FireRating (IfcLabel) required" ] } ], json["specifications"]
    assert_equal({ "facet" => "property", "pset_name" => "Pset_DoorCommon", "prop_name" => "FireRating", "value_type" => "IfcLabel",
                   "cardinality" => "required", "value" => nil }, @worker.requests[:ids_build].sole.dig("specifications", 0, "requirements", 0))
    assert_equal 0, RuleSet.count, "a draft saves nothing"

    post api_v1_programme_rule_sets_path(programmes(:demo)), params: { xml: json["xml"], name: "Door rules" }, as: :json
    assert_response :created
    assert_equal [ "Door rules", true, 1 ], json.values_at("name", "active", "specification_count")
    assert_equal "door-rules.ids", RuleSet.find(json["id"]).ids_file.filename.to_s
  end

  test "the other recorded drafts follow docs/demo-fixtures.md" do
    post draft_api_v1_programme_rule_sets_path(programmes(:demo)), params: { text: "External walls must say whether they are load bearing" }, as: :json
    assert_equal [ "IfcWall", [ "Pset_WallCommon.IsExternal (IfcBoolean) required", "Pset_WallCommon.LoadBearing (IfcBoolean) required" ] ],
      json["specifications"].sole.values_at("applicability", "requirements")
    assert_equal "true", @worker.requests[:ids_build].last.dig("specifications", 0, "requirements", 0, "value")

    post draft_api_v1_programme_rule_sets_path(programmes(:demo)), params: { text: "AC units need a cooling capacity and an asset tag" }, as: :json
    assert_equal [ "IfcUnitaryEquipment.AIRCONDITIONINGUNIT",
                   [ "Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity (IfcPowerMeasure) required", "CPset_DemoProgramme.AssetTag (IfcLabel) required" ] ],
      json["specifications"].sole.values_at("applicability", "requirements")
  end

  test "an unrecorded text without an API key returns 503 AI_UNAVAILABLE; a worker draft error returns 422" do
    post draft_api_v1_programme_rule_sets_path(programmes(:demo)), params: { text: "Stairs need handrails" }, as: :json
    assert_equal [ 503, "AI_UNAVAILABLE", "Set ANTHROPIC_API_KEY to draft rules from plain language." ],
      [ response.status, json.dig("error", "code"), json.dig("error", "message") ]

    def @worker.ids_build(_draft) = raise(Worker::Error.new("worker /ids/build returned 422: unknown property Pset_DoorCommon.FireRating", code: "INVALID_IDS_DRAFT", status: 422))
    post draft_api_v1_programme_rule_sets_path(programmes(:demo)), params: { text: "Every door needs a fire rating" }, as: :json
    assert_equal [ 422, "INVALID_IDS_DRAFT" ], [ response.status, json.dig("error", "code") ]
    assert_includes json.dig("error", "message"), "Pset_DoorCommon.FireRating"

    post draft_api_v1_programme_rule_sets_path(programmes(:demo)), params: { text: "x" * 4001 }, as: :json
    assert_equal [ 422, "text_too_long" ], [ response.status, json.dig("error", "code") ]
  end

  test "a rule set is a programme rule set by default; the one baseline has no programme" do
    assert_equal "programme", programmes(:demo).rule_sets.create!(name: "rules").kind
    assert_equal [ "Programme can't be blank" ], RuleSet.new(name: "orphan").tap(&:validate).errors.full_messages
    assert_equal [ "Programme must be blank" ],
      RuleSet.new(name: "tied", kind: "baseline", programme: programmes(:demo)).tap(&:validate).errors.full_messages
    create_baseline!
    assert_raises(ActiveRecord::RecordNotUnique) { RuleSet.new(name: "second", kind: "baseline").save!(validate: false) }
  end

  test "owners cannot upload, replace or deactivate the baseline; the list shows it last" do
    baseline = create_baseline!
    old = programmes(:demo).rule_sets.create!(name: "old").tap(&:activate!)

    post api_v1_programme_rule_sets_path(programmes(:demo)), params: { file: ids_file, name: "new", kind: "baseline" }
    assert_response :created
    assert_equal [ "new", "programme", true ], json.values_at("name", "kind", "active")
    assert_equal [ false, true ], [ old.reload.active, baseline.reload.active ]

    get api_v1_programme_rule_sets_path(programmes(:demo))
    json["rule_sets"].each { |r| assert_schema("RuleSet", r) }
    assert_equal [ [ "new", "programme", true ], [ "old", "programme", false ], [ "Baseline model hygiene", "baseline", true ] ],
      json["rule_sets"].map { |r| r.values_at("name", "kind", "active") }
  end

  test "contractors and engineers cannot draft or upload rules" do
    [ users(:contractor_a), users(:engineer) ].each do |user|
      sign_in_as user
      post draft_api_v1_programme_rule_sets_path(programmes(:demo)), params: { text: "Every door needs a fire rating" }, as: :json
      assert_response :forbidden
      post api_v1_programme_rule_sets_path(programmes(:demo)), params: { xml: IDS }, as: :json
      assert_response :forbidden
    end
    assert_empty @worker.requests[:ids_build]
  end
end
