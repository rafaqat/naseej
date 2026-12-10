require "test_helper"

class MapJobTest < ActiveJob::TestCase
  setup do
    load_reference!
    @upload = parsed_upload(users(:contractor_a), "contractor_a.ifc")
  end

  def parsed_upload(user, file_name)
    create_upload(user: user, file_name: file_name).tap { |u| ParseJob.perform_now(u) }
  end

  test "proposes one rule per source key from the recorded answers and waits for review" do
    MapJob.perform_now(@upload)
    @upload.reload

    assert_equal "awaiting_review", @upload.status
    assert_equal({ "element_count" => 22, "property_count" => 94, "nonstandard_property_count" => 90, "source_key_count" => 10,
                   "auto_applied_count" => 0, "proposed_count" => 11 }, @upload.stats)
    rules = MappingRule.where(programme: programmes(:demo)).index_by { |r| [ r.source_prop, r.confidence ] }
    family = rules.fetch([ "Family", 0.88 ])
    assert_equal [ "classify", "revit", "IfcBuildingElementProxy", false ], [ family.outcome, family.source_tool, family.applies_to_ifc_class, family.safety_critical ]
    asset = rules.fetch([ "AssetTag_NEOM", 0.82 ])
    assert_nil asset.applies_to_ifc_class, "AC units and doors share the field"
    assert_equal "urn:programme:#{programmes(:demo).id}:asset-tag", Concept.find(asset.concept_ids.first).uri
    assert_equal [ true, true, true ], [ "FR_Rating", "Ext", "LoadBearing_YN" ].map { |p| MappingRule.find_by!(source_prop: p).safety_critical }

    size = MappingProposal.find_by!(mapping_rule: rules.fetch([ "Size", 0.86 ]))
    assert_equal({ "before" => "900x2100", "after" => [
      { "label" => "IfcDoor.OverallWidth", "value" => "split|parse_number(900x2100)", "error" => nil },
      { "label" => "IfcDoor.OverallHeight", "value" => "split|parse_number(900x2100)", "error" => nil }
    ] }, size.samples.first)
    assert_equal [ "1000x2100", "900x2100" ], size.samples.map { |s| s["before"] }.sort
  end

  test "running twice creates no duplicate rules or proposals" do
    2.times { MapJob.perform_now(@upload) }
    assert_equal [ 11, 11 ], [ MappingRule.count, @upload.mapping_proposals.count ]
  end

  test "a second upload with the same fields links to the pending rules instead of asking again" do
    MapJob.perform_now(@upload)
    upload_b = parsed_upload(users(:contractor_b), "contractor_b.ifc")
    Integrations.proposer = Object.new.tap { |o| def o.propose(*) = raise("the AI must not be asked again") }

    MapJob.perform_now(upload_b)

    assert_equal 11, MappingRule.count
    assert_equal "awaiting_review", upload_b.reload.status
    assert_equal @upload.proposed_rules.pluck(:id).sort, upload_b.proposed_rules.pluck(:id).sort
    cooling_ranks = upload_b.mapping_proposals.joins(:mapping_rule).where(mapping_rules: { source_prop: "Cooling_kW_Mfr" }).order(:rank).pluck(:rank)
    assert_equal [ 1, 2 ], cooling_ranks
  end

  test "an upload whose fields are all in the library skips review" do
    MapJob.perform_now(@upload)
    MappingRule.where(status: "proposed").each { |r| r.update!(status: "approved", approved_at: Time.current) }
    upload_b = parsed_upload(users(:contractor_b), "contractor_b.ifc")

    assert_enqueued_with(job: RepairJob, args: [ upload_b ]) { MapJob.perform_now(upload_b) }
    assert_equal "repairing", upload_b.reload.status
    assert_equal 0, upload_b.mapping_proposals.count
  end

  test "answers naming unknown concepts or transforms, and weak answers, become no_match" do
    recorded = {
      "Mechanical.Cooling_kW_Mfr" => [ { "outcome" => "property", "confidence" => 0.95, "rationale" => "invented",
                                         "targets" => [ { "concept_uri" => "ifc4x3:Pset_Made.Up", "transforms" => [] } ] } ],
      "Identity Data.FR_Rating" => [ { "outcome" => "transform", "confidence" => 0.95, "rationale" => "code",
                                       "targets" => [ { "concept_uri" => "ifc4x3:Pset_DoorCommon.FireRating", "transforms" => [ { "name" => "ruby_eval", "args" => {} } ] } ] } ],
      "Phasing.Status" => [ { "outcome" => "transform", "confidence" => 0.4, "rationale" => "unsure",
                              "targets" => [ { "concept_uri" => "ifc4x3:Pset_WallCommon.Status", "transforms" => [] } ] } ]
    }
    Integrations.proposer = Proposers::Fake.new(path: write_responses(recorded))

    MapJob.perform_now(@upload)

    outcomes = MappingRule.all.to_h { |r| [ r.source_prop, [ r.outcome, r.targets ] ] }
    assert_equal [ "no_match", [] ], outcomes["Cooling_kW_Mfr"]
    assert_equal [ "no_match", [] ], outcomes["FR_Rating"]
    assert_equal [ "no_match", [] ], outcomes["Status"]
    assert_equal "Below 0.5 confidence: unsure", MappingRule.find_by!(source_prop: "Status").rationale
    assert_equal "No recorded response for this field.", MappingRule.find_by!(source_prop: "Workset").rationale
  end

  private
    def write_responses(responses)
      Rails.root.join("tmp/recorded_#{SecureRandom.hex(4)}.json").tap { |p| p.write({ responses: responses }.to_json) }
    end
end
