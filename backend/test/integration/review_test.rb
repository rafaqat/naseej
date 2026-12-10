require "test_helper"

class ReviewTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  setup do
    load_reference!
    @upload = create_upload
    perform_enqueued_jobs { ParseJob.perform_now(@upload) }
    assert_equal "awaiting_review", @upload.reload.status
  end

  def rule(prop, rank: 1)
    MappingRule.joins(:mapping_proposals).find_by!(source_prop: prop, mapping_proposals: { rank: rank })
  end

  test "only engineers, owners and admins see the queue; only engineers act on it" do
    sign_in_as users(:contractor_a)
    get api_v1_review_path, params: { programme_id: programmes(:demo).id }
    assert_response :forbidden

    sign_in_as users(:owner)
    get api_v1_review_path, params: { programme_id: programmes(:demo).id }
    assert_response :ok
    post approve_api_v1_mapping_rule_path(rule("Workset"))
    assert_equal [ 403, "forbidden" ], [ response.status, json.dig("error", "code") ]
    post bulk_approve_api_v1_mapping_rules_path, params: { programme_id: programmes(:demo).id }, as: :json
    assert_response :forbidden
    assert_equal "proposed", rule("Workset").status
  end

  test "a review group shows the source key, usage and ranked proposals" do
    sign_in_as users(:engineer)
    get api_v1_review_path, params: { programme_id: programmes(:demo).id }
    fr = json["groups"].find { |g| g["source"]["source_prop"] == "FR_Rating" }

    assert_equal({ "source_tool" => "revit", "source_manufacturer" => nil, "source_pset" => "Identity Data", "source_prop" => "FR_Rating",
                   "source_unit" => nil, "applies_to_ifc_class" => "IfcDoor" }, fr["source"])
    assert_equal [ 6, [ "IfcDoor" ], [ @upload.id ] ], fr.values_at("element_count", "ifc_classes", "upload_ids")
    proposal = fr["proposals"].sole
    assert_equal [ "transform", true, 0.9, "proposed", "ai" ], proposal["rule"].values_at("outcome", "safety_critical", "confidence", "status", "proposed_by")
    assert_equal [ { "name" => "parse_number", "args" => {} }, { "name" => "format", "args" => { "template" => "EI{}" } } ],
      proposal.dig("rule", "targets", 0, "transforms")
    assert_equal({ "uri" => "ifc4x3:Pset_DoorCommon.FireRating", "is_extension" => false, "safety_critical" => true },
      proposal.dig("rule", "targets", 0, "concept").slice("uri", "is_extension", "safety_critical"))
    assert_equal [ { "before" => "60 min", "after" => [ { "label" => "Pset_DoorCommon.FireRating", "value" => "parse_number|format(60 min)", "error" => nil } ] } ],
      proposal["samples"]
  end

  test "approve records the approver and rejects the alternative; reject leaves the field unmapped" do
    sign_in_as users(:engineer)
    post approve_api_v1_mapping_rule_path(rule("Cooling_kW_Mfr"))

    assert_response :ok
    assert_equal [ "approved", "Programme Engineer" ], json.values_at("status", "approved_by")
    assert_equal "rejected", rule("Cooling_kW_Mfr", rank: 2).status

    post reject_api_v1_mapping_rule_path(rule("Workset"))
    assert_equal "rejected", json["status"]
    post approve_api_v1_mapping_rule_path(rule("Workset"))
    assert_equal [ 422, "not_reviewable" ], [ response.status, json.dig("error", "code") ]
  end

  test "patch corrects a proposal, keeps it proposed and refreshes samples" do
    sign_in_as users(:engineer)
    status = rule("Status")
    patch api_v1_mapping_rule_path(status), params: {
      outcome: "transform",
      targets: [ { concept_uri: "ifc4x3:Pset_WallCommon.Status", transforms: [ { name: "trim", args: {} }, { name: "enum_map", args: { map: { "new" => "NEW", "existing" => "EXISTING" } } } ] } ]
    }, as: :json

    assert_response :ok
    assert_schema("Proposal", json)
    assert_equal [ 1, "proposed", "user" ], [ json["rank"], json.dig("rule", "status"), json.dig("rule", "proposed_by") ]
    assert_equal "trim|enum_map(New)", json["samples"].find { |s| s["before"] == "New" }.dig("after", 0, "value")
    assert_equal %w[trim enum_map], status.reload.targets.first["transforms"].map { |t| t["name"] }

    patch api_v1_mapping_rule_path(status), params: { outcome: "transform", targets: [ { concept_uri: "ifc4x3:Pset_WallCommon.Status", transforms: [ { name: "enum_map", args: { map: { "new" => "BRANDNEW" } } } ] } ] }, as: :json
    assert_equal [ 422, "invalid_rule", "enum_map: BRANDNEW not allowed for ifc4x3:Pset_WallCommon.Status" ],
      [ response.status, json.dig("error", "code"), json.dig("error", "message") ]

    patch api_v1_mapping_rule_path(status), params: { outcome: "extension", targets: [ { extension_name: "Wall phase", transforms: [] } ] }, as: :json
    assert_response :ok
    assert_equal [ true, "urn:programme:#{programmes(:demo).id}:wall-phase" ], json.dig("rule", "targets", 0, "concept").values_at("is_extension", "uri")
  end

  test "bulk approve takes rank-1 proposals at 0.9 or more and skips safety-critical ones" do
    sign_in_as users(:engineer)
    post bulk_approve_api_v1_mapping_rules_path, params: { programme_id: programmes(:demo).id, min_confidence: 0.5 }, as: :json

    assert_equal({ "approved" => 4, "skipped_safety_critical" => 3 }, json)
    assert_equal %w[Cooling_kW_Mfr Phase\ Created Status Workset], MappingRule.where(status: "approved").pluck(:source_prop).sort
    assert_equal %w[Ext FR_Rating LoadBearing_YN], MappingRule.where(status: "proposed", safety_critical: true).pluck(:source_prop).sort
    assert_equal "awaiting_review", @upload.reload.status
  end

  test "the library lists approved rules with search" do
    rule("Workset").approve!(by: users(:engineer))
    sign_in_as users(:contractor_a)
    get api_v1_mapping_rules_path, params: { status: "approved", q: "works" }
    assert_equal [ [ "Workset", "keep", "Programme Engineer", 0 ] ],
      json["rules"].map { |r| [ r.dig("source", "source_prop"), r["outcome"], r["approved_by"], r["times_applied"] ] }

    get api_v1_mapping_rules_path, params: { q: "SensibleCooling" }
    assert_equal [], json["rules"]

    get api_v1_mapping_rules_path, params: { status: "proposed" }
    assert_equal [], json["rules"]

    sign_in_as users(:engineer)
    get api_v1_mapping_rules_path, params: { q: "SensibleCooling" }
    assert_equal [ "Cooling_kW_Mfr" ], json["rules"].map { |r| r.dig("source", "source_prop") }
  end

  test "concept search filters by class and includes programme extensions" do
    sign_in_as users(:engineer)
    get api_v1_concepts_path, params: { q: "FireRating", ifc_class: "IfcDoor" }
    json["concepts"].each { |c| assert_schema("Concept", c) }
    assert_equal [ "ifc4x3:Pset_DoorCommon.FireRating" ], json["concepts"].map { |c| c["uri"] }

    get api_v1_concepts_path, params: { q: "AssetTag", programme_id: programmes(:demo).id }
    assert_equal [ "urn:programme:#{programmes(:demo).id}:asset-tag" ], json["concepts"].map { |c| c["uri"] }
  end
end
