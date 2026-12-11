require "test_helper"

class RepairCheckScoreTest < ActiveJob::TestCase
  setup do
    load_reference!
    @rule_set = programmes(:demo).rule_sets.create!(name: "rules", specification_count: 2)
    @rule_set.ids_file.attach(io: StringIO.new("<ids:ids/>"), filename: "rules.ids")
    @rule_set.activate!
    @upload = create_upload
    ParseJob.perform_now(@upload)
    MapJob.perform_now(@upload)
    MappingRule.where(status: "proposed").joins(:mapping_proposals).where(mapping_proposals: { rank: 1 }).distinct
      .where.not(source_prop: "LoadBearing_YN").find_each { |r| r.approve!(by: users(:engineer)) }
  end

  test "repair sends approved rules as operations and records what the worker applied" do
    assert_enqueued_with(job: CheckJob) { RepairJob.perform_now(@upload) }
    plan = @worker.requests[:repair].last

    assert_equal "DemoProgramme", plan[:programme_code]
    cooling = plan[:operations].find { |op| op[:global_id] == "contractor_a-ac-1" && op[:source][:prop_name] == "Cooling_kW_Mfr" }
    assert_equal [ { kind: "property", pset_name: "Pset_UnitaryEquipmentTypeAirConditioningUnit", prop_name: "SensibleCoolingCapacity",
                     value_type: "IfcPowerMeasure", transforms: [ { "name" => "unit", "args" => { "from" => "kW", "to" => "W" } } ] } ],
      cooling[:targets]
    assert_equal({ pset_name: "Identity Data", prop_name: "Family", source: "type" },
      plan[:operations].find { |op| op[:outcome] == "classify" }[:source])
    assert_empty plan[:operations].select { |op| op[:source][:prop_name].in?([ "Workset", "Phase Created", "LoadBearing_YN" ]) },
      "keep rules and unapproved rules send no operation"

    @upload.reload
    assert_equal 46, @upload.mapping_applications.count, "42 property values plus 4 reclassified AC units"
    assert_equal [ "IfcUnitaryEquipment", "AIRCONDITIONINGUNIT" ],
      @upload.elements.find_by!(global_id: "contractor_a-ac-1").then { |e| [ e.current_ifc_class, e.current_predefined_type ] }
    assert_equal "IfcBuildingElementProxy", @upload.elements.find_by!(global_id: "contractor_a-planter-1").current_ifc_class
    assert_equal "contractor_a.repaired.ifc", @upload.repaired_file.filename.to_s
    assert_includes @upload.repaired_file.download, FakeWorker::REPAIRED_MARK

    RepairJob.perform_now(@upload)
    assert_equal 46, @upload.mapping_applications.count, "a retry replaces the applications instead of adding to them"
  end

  test "check stores both phases and counts issues per element; score fills the scorecard" do
    RepairJob.perform_now(@upload)
    CheckJob.perform_now(@upload)

    before, after = @upload.check_results.order(:phase).to_a.then { |rs| rs.partition { |r| r.phase == "before_repair" }.map(&:first) }
    assert_equal [ 1, 6, 0.143 ], [ before.passed, before.failed, before.pass_rate ]
    assert_equal [ 7, 0, 1.0 ], [ after.passed, after.failed, after.pass_rate ]
    assert_equal({ "global_id" => "contractor_a-door-1", "specification" => "Doors have a fire rating", "reason" => "The property set does not exist" },
      before.failures.first)
    assert_equal [ 0 ], @upload.elements.distinct.pluck(:issue_count)
    assert_equal [ false, true ], @worker.requests[:validate].map { |r| r[:repaired] }

    @upload.answer_key.attach(io: StringIO.new('{"damages":[]}'), filename: "answer_key.json")
    ScoreJob.perform_now(@upload)
    card = @upload.reload.scorecard
    assert_equal "done", @upload.status
    assert_equal [ 42, 0, 2, 2, 4 ], [ card.recovered_props, card.auto_recovered_props, card.unmapped_props, card.unmapped_safety_critical, card.reclassified_elements ]
    assert_equal [ 80.0, true, 0.92, 0.97 ], [ card.score, card.is_generated, card.recall, card.precision ]
  end

  test "with the baseline, check stores two phases for each kind; only programme failures make an element failing" do
    create_baseline!
    RepairJob.perform_now(@upload)
    CheckJob.perform_now(@upload)

    results = @upload.check_results.includes(:rule_set).map { |r| [ r.rule_set.kind, r.phase, r.passed, r.failed, r.pass_rate, r.bcf.attached? ] }
    assert_equal [ [ "baseline", "after_repair", 1, 22, 0.043, true ], [ "baseline", "before_repair", 1, 22, 0.043, true ],
                   [ "programme", "after_repair", 7, 0, 1.0, true ], [ "programme", "before_repair", 1, 6, 0.143, true ] ], results.sort
    assert_equal 4, @worker.requests[:validate].size
    door = @upload.elements.find_by!(global_id: "contractor_a-door-1")
    assert_equal [ 1, false ], [ door.issue_count, door.fails_programme_rules ]
    assert_equal [ 1 ], @upload.elements.distinct.pluck(:issue_count), "every element misses a description after repair"
    assert_equal "contractor_a.baseline.before_repair.bcf",
      @upload.check_results.joins(:rule_set).find_by!(phase: "before_repair", rule_sets: { kind: "baseline" }).bcf.filename.to_s

    ScoreJob.perform_now(@upload)
    card = @upload.reload.scorecard
    assert_equal [ 0.143, 1.0, 0.043, 0.043, 80.0 ],
      card.values_at(:ids_pass_rate_before, :ids_pass_rate_after, :hygiene_pass_rate_before, :hygiene_pass_rate_after, :score)

    @rule_set.update!(active: false)
    CheckJob.perform_now(@upload)
    assert_equal [ "baseline" ], @upload.check_results.includes(:rule_set).map { |r| r.rule_set.kind }.uniq,
      "a rerun drops the results of a rule set that is no longer active"
  end

  test "without an active rule set the check is skipped and the score uses the mapped share" do
    @rule_set.update!(active: false)
    RepairJob.perform_now(@upload)
    CheckJob.perform_now(@upload)
    ScoreJob.perform_now(@upload)

    card = @upload.reload.scorecard
    assert_equal 0, @upload.check_results.count
    assert_equal [ nil, nil ], [ card.ids_pass_rate_before, card.ids_pass_rate_after ]
    assert_equal (100.0 * 88 / 90 - 20).round(1), card.score
    assert_equal [ false, nil ], [ card.is_generated, card.recall ]
  end
end
