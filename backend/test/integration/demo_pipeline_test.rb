require "test_helper"

# SPEC §15 demo path: contractor A is repaired after live approvals, then contractor B's model with the
# same fields is repaired with no human step.
class DemoPipelineTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  setup do
    load_reference!
    programmes(:demo).rule_sets.create!(name: "Demo programme rules", specification_count: 2).tap do |rs|
      rs.ids_file.attach(io: StringIO.new("<ids:ids><ids:specification/></ids:ids>"), filename: "demo.ids")
      rs.activate!
    end
    create_baseline!
  end

  test "upload A waits for review, approvals repair it, and upload B is repaired from the library" do
    upload_a = upload_as(users(:contractor_a), "contractor_a.ifc")
    assert_equal "awaiting_review", upload_a.status
    assert_equal 11, upload_a.proposed_rules.count, "10 source keys plus the cooling alternative"

    sign_in_as users(:engineer)
    get api_v1_review_path, params: { programme_id: programmes(:demo).id }
    groups = json["groups"]
    groups.each { |g| assert_schema("ReviewGroup", g) }
    assert_equal 10, groups.size
    cooling = groups.find { |g| g["source"]["source_prop"] == "Cooling_kW_Mfr" }
    assert_equal [ 1, 2 ], cooling["proposals"].map { |p| p["rank"] }
    assert_equal [ "SensibleCoolingCapacity", "LatentCoolingCapacity" ],
      cooling["proposals"].map { |p| p.dig("rule", "targets", 0, "concept", "prop_name") }
    assert_equal({ "before" => 35.0, "after" => [ { "label" => "Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity", "value" => "unit(35.0)", "error" => nil } ] },
      cooling.dig("proposals", 0, "samples", 0))

    perform_enqueued_jobs do
      post bulk_approve_api_v1_mapping_rules_path, params: { programme_id: programmes(:demo).id }, as: :json
      assert_equal({ "approved" => 4, "skipped_safety_critical" => 3 }, json)
      MappingRule.where(status: "proposed").joins(:mapping_proposals).where(mapping_proposals: { rank: 1 }).distinct.find_each do |rule|
        post approve_api_v1_mapping_rule_path(rule)
        assert_response :ok
      end
    end

    upload_a.reload
    assert_equal "done", upload_a.status
    assert_equal 0, upload_a.pending_review_count
    card_a = upload_a.scorecard
    assert_equal 4, card_a.reclassified_elements, "AC proxies only; the match step leaves planters as proxies"
    assert_equal 0, card_a.auto_recovered_props, "A's rules were approved after A arrived"
    assert_equal 44, card_a.recovered_props
    assert_in_delta 0.143, card_a.ids_pass_rate_before, 0.001
    assert_in_delta 1.0, card_a.ids_pass_rate_after
    assert_equal [ 0.043, 0.043 ], [ card_a.hygiene_pass_rate_before, card_a.hygiene_pass_rate_after ]
    assert_equal 100.0, card_a.score, "the baseline does not change the score"
    assert_equal 0, card_a.unmapped_props

    upload_b = upload_as(users(:contractor_b), "contractor_b.ifc")
    assert_equal "done", upload_b.status
    assert_equal 0, upload_b.mapping_proposals.count
    assert_equal 0, MappingRule.where(status: "proposed").count
    card_b = upload_b.scorecard
    assert_equal 31, card_b.auto_recovered_props
    assert_equal card_b.recovered_props, card_b.auto_recovered_props
    assert_equal 3, card_b.reclassified_elements
    assert_equal upload_b.stats["nonstandard_property_count"], upload_b.stats["auto_applied_count"]
    assert_equal [ 0.2, 1.0, 0.063, 0.063, 100.0 ],
      card_b.values_at(:ids_pass_rate_before, :ids_pass_rate_after, :hygiene_pass_rate_before, :hygiene_pass_rate_after, :score)

    get api_v1_upload_path(upload_b)
    assert_schema("Upload", json)
    get api_v1_programme_scorecards_path(programmes(:demo))
    json["scorecards"].each { |c| assert_schema("Scorecard", c) }
    sign_in_as users(:engineer)
    get api_v1_upload_check_results_path(upload_a)
    json["check_results"].each { |c| assert_schema("CheckResult", c) }
    get api_v1_upload_elements_path(upload_a)
    json["elements"].each { |e| assert_schema("ElementSummary", e) }
    assert_equal({ [ "repaired", 1 ] => 20, [ "passing", 1 ] => 2 }, json["elements"].map { |e| e.values_at("status", "issue_count") }.tally,
      "baseline failures count as issues but do not make the repaired model fail")
    get api_v1_upload_elements_path(upload_a), params: { filter: "issues" }
    assert_equal 0, json["total"], "issues are programme failures after repair; hygiene findings are not issues"
    get api_v1_element_path(upload_a.elements.find_by!(global_id: "contractor_a-door-1"))
    assert_schema("ElementDetail", json)
    assert_equal [ [ "programme", "before_repair", "Doors have a fire rating", false ],
                   [ "programme", "after_repair", "Doors have a fire rating", true ],
                   [ "baseline", "before_repair", "Elements have descriptions", false ],
                   [ "baseline", "after_repair", "Elements have descriptions", false ] ],
      json["ids_results"].map { |r| r.values_at("kind", "phase", "specification", "passed") }
    get api_v1_mapping_rules_path, params: { status: "approved" }
    json["rules"].each { |r| assert_schema("MappingRule", r) }
    get api_v1_session_path
    assert_schema("SessionResponse", json)
  end

  private
    def upload_as(user, file_name)
      sign_in_as user
      perform_enqueued_jobs do
        post api_v1_programme_uploads_path(programmes(:demo)),
          params: { file: Rack::Test::UploadedFile.new(StringIO.new(DemoModel.ifc_text(file_name)), "application/octet-stream", original_filename: file_name) }
        assert_response :created
      end
      Upload.find(json["id"])
    end
end
