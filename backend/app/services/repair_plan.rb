# Builds the worker's /repair plan (docs/contracts.md §5) from the approved library rules that match
# each non-standard field of the upload. `keep` rules match but send no operation.
module RepairPlan
  module_function

  def build(upload)
    matcher = LibraryMatcher.for(upload)
    matches = UploadFields.nonstandard(upload).filter_map { |field| (rule = matcher.match(field)) && [ field, rule ] }
    matches.reject! { |_, rule| rule.outcome == "keep" }
    concepts = Concept.where(id: matches.flat_map { |_, rule| rule.concept_ids }.uniq).index_by(&:id)

    operations = matches.map do |field, rule|
      {
        global_id: field.global_id, rule_id: rule.id, outcome: rule.outcome,
        source: { pset_name: field.pset_name, prop_name: field.prop_name, source: field.source },
        targets: rule.resolved_targets(concepts).map { |t| t[:concept].repair_target(t[:transforms]) }
      }
    end
    { programme_code: upload.programme.code, operations: operations }
  end
end
