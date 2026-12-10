require "test_helper"

class ResultsTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  IDS = '<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:specifications>' \
        '<ids:specification name="a"/><ids:specification name="b"/></ids:specifications></ids:ids>'.freeze

  setup do
    load_reference!
    sign_in_as users(:owner)
    post api_v1_programme_rule_sets_path(programmes(:demo)),
      params: { file: Rack::Test::UploadedFile.new(StringIO.new(IDS), "application/xml", original_filename: "demo.ids"), name: "Demo rules" }
    assert_response :created

    @upload = create_upload
    perform_enqueued_jobs do
      ParseJob.perform_now(@upload)
      MappingRule.where(status: "proposed").joins(:mapping_proposals).where(mapping_proposals: { rank: 1 }).distinct
        .find_each { |r| r.approve!(by: users(:engineer)) }
    end
    assert_equal "done", @upload.reload.status
  end

  test "rule sets: owners upload IDS, the newest is the only active one, contractors cannot" do
    assert_schema("RuleSet", json)
    assert_equal [ "Demo rules", true, 2 ], json.values_at("name", "active", "specification_count")
    post api_v1_programme_rule_sets_path(programmes(:demo)),
      params: { file: Rack::Test::UploadedFile.new(StringIO.new(IDS), "application/xml", original_filename: "v2.ids") }
    get api_v1_programme_rule_sets_path(programmes(:demo))
    assert_equal [ [ "v2", true ], [ "Demo rules", false ] ], json["rule_sets"].map { |r| r.values_at("name", "active") }

    post api_v1_programme_rule_sets_path(programmes(:demo)),
      params: { file: Rack::Test::UploadedFile.new(StringIO.new("<html/>"), "application/xml", original_filename: "x.ids") }
    assert_equal [ 422, "invalid_ids" ], [ response.status, json.dig("error", "code") ]

    sign_in_as users(:contractor_a)
    post api_v1_programme_rule_sets_path(programmes(:demo)),
      params: { file: Rack::Test::UploadedFile.new(StringIO.new(IDS), "application/xml", original_filename: "x.ids") }
    assert_response :forbidden
  end

  test "elements list filters changed elements and the detail shows before, after, applications and IDS results" do
    sign_in_as users(:contractor_a)
    get api_v1_upload_elements_path(@upload), params: { filter: "changed" }
    assert_equal [ 20, 100, 1 ], json.values_at("total", "per_page", "page"), "every element except the 2 planters"
    ac = json["elements"].find { |e| e["global_id"] == "contractor_a-ac-1" }
    assert_equal({ "ifc_class" => "IfcUnitaryEquipment", "original_ifc_class" => "IfcBuildingElementProxy", "predefined_type" => "AIRCONDITIONINGUNIT",
                   "changed" => true, "issue_count" => 0, "status" => "repaired" },
      ac.slice("ifc_class", "original_ifc_class", "predefined_type", "changed", "issue_count", "status"))

    get api_v1_upload_elements_path(@upload), params: { filter: "issues" }
    assert_equal 0, json["total"]

    door = @upload.elements.find_by!(global_id: "contractor_a-door-1")
    get api_v1_element_path(door)
    assert_equal %w[before_repair after_repair], json["ids_results"].map { |r| r["phase"] }
    assert_equal [ false, true ], json["ids_results"].map { |r| r["passed"] }
    assert_equal 3, json["applications"].size
    repaired = json["properties_after"].select { |p| p["source"] == "repair" }
    assert_equal [ [ "Attributes", "OverallHeight" ], [ "Attributes", "OverallWidth" ], [ "CPset_DemoProgramme", "AssetTag" ], [ "Pset_DoorCommon", "FireRating" ] ],
      repaired.map { |p| p.values_at("pset_name", "prop_name") }.sort
    assert_equal json["properties_before"].size + 4, json["properties_after"].size

    sign_in_as users(:contractor_b)
    get api_v1_element_path(door)
    assert_response :not_found
  end

  test "check results and scorecards; contractors see only their own scorecards" do
    sign_in_as users(:engineer)
    get api_v1_upload_check_results_path(@upload)
    assert_equal [ [ "after_repair", 1.0, "Demo rules" ], [ "before_repair", 0.143, "Demo rules" ] ],
      json["check_results"].map { |c| [ c["phase"], c["pass_rate"], c.dig("rule_set", "name") ] }

    get api_v1_programme_scorecards_path(programmes(:demo))
    card = json["scorecards"].sole
    assert_equal [ @upload.id, "contractor_a.ifc", 44, 0, 4, 100.0, false, nil ],
      card.values_at("upload_id", "file_name", "recovered_props", "unmapped_props", "reclassified_elements", "score", "is_generated", "recall")

    sign_in_as users(:contractor_b)
    get api_v1_programme_scorecards_path(programmes(:demo))
    assert_equal [], json["scorecards"]
  end

  test "each check stores the worker's BCF, downloadable with the same access as the upload" do
    assert @worker.requests[:validate].all? { |r| r[:bcf] }, "CheckJob asks for BCF"
    sign_in_as users(:contractor_a)
    get api_v1_upload_check_results_path(@upload)
    json["check_results"].each { |c| assert_schema("CheckResult", c) }
    assert_equal [ true, true ], json["check_results"].map { |c| c["has_bcf"] }

    result = @upload.check_results.find_by!(phase: "before_repair")
    get bcf_api_v1_check_result_path(result)
    assert_response :ok
    assert_equal FakeWorker::BCF, response.body.b
    assert_match(/attachment; filename="contractor_a.before_repair.bcf"/, response.headers["Content-Disposition"])

    sign_in_as users(:contractor_b)
    get bcf_api_v1_check_result_path(result)
    assert_response :not_found

    result.bcf.purge
    sign_in_as users(:engineer)
    get bcf_api_v1_check_result_path(result)
    assert_equal [ 404, "not_found" ], [ response.status, json.dig("error", "code") ]
  end

  test "the upload shows the worker's schema check from the parse header" do
    sign_in_as users(:contractor_a)
    get api_v1_upload_path(@upload)
    assert_schema("Upload", json)
    assert_equal({ "file_schema" => "IFC4X3_ADD2", "official_identifier" => "IFC4X3_ADD2", "supported" => true, "warnings" => [] }, json["schema_check"])
  end
end
