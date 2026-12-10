# Map from the library, then ask the AI about the fields no approved rule covers (SPEC §8 steps 2-4).
# MappingApplications are recorded at repair time, from what the worker actually changed.
class MapJob < PipelineJob
  def perform(upload)
    upload.advance!("mapping")
    fields = UploadFields.nonstandard(upload)
    matcher = LibraryMatcher.for(upload)
    unmatched = fields.reject { |field| matcher.match(field) }
    ProposalWriter.new(upload).call(ProposalGroup.build(unmatched, source_tool: upload.source_tool))

    upload.merge_stats!(
      nonstandard_property_count: fields.size,
      source_key_count: fields.map(&:group_key).uniq.size,
      auto_applied_count: fields.size - unmatched.size,
      proposed_count: upload.proposed_rules.distinct.count
    )
    if upload.pending_review_count.positive?
      upload.advance!("awaiting_review")
    else
      upload.advance!("repairing")
      RepairJob.perform_later(upload)
    end
  end
end
