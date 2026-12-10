require "test_helper"

class MappingRuleTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper

  setup { load_reference! }

  def rule(**attrs)
    MappingRule.create!({ programme: programmes(:demo), source_tool: "revit", source_pset: "Other", source_prop: "Workset",
      outcome: "keep", confidence: 0.9 }.merge(attrs))
  end

  test "approving a rule rejects the other proposals and supersedes the old approval for the same key" do
    old = rule(status: "approved", approved_at: 1.day.ago)
    chosen = rule
    alternative = rule
    other_key = rule(source_prop: "Phase Created")

    chosen.approve!(by: users(:engineer))

    assert_equal %w[approved rejected superseded proposed], [ chosen, alternative, old, other_key ].map { |r| r.reload.status }
    assert_equal users(:engineer), chosen.approved_by
  end

  test "a no_match rule cannot be approved until corrected" do
    error = assert_raises(MappingRule::NotReviewable) { rule(outcome: "no_match").approve!(by: users(:engineer)) }
    assert_equal "a no_match rule needs a correction before approval", error.message
  end

  test "the last review decision releases the upload to repair, once" do
    upload = create_upload(status: "awaiting_review")
    first, second = rule, rule(source_prop: "Phase Created")
    [ first, second ].each { |r| MappingProposal.create!(upload: upload, mapping_rule: r, rank: 1) }

    first.approve!(by: users(:engineer))
    assert_equal "awaiting_review", upload.reload.status
    assert_no_enqueued_jobs(only: RepairJob) { upload.release_from_review! }

    assert_enqueued_with(job: RepairJob, args: [ upload ]) { second.reject! }
    assert_equal "repairing", upload.reload.status
    assert_no_enqueued_jobs(only: RepairJob) { upload.release_from_review! }
  end
end
