# Scorecard per upload (SPEC §8 step 7). The score is the IDS pass rate after repair, as 0-100, less 10
# points per unmapped safety-critical field. With no active rule set the base is the share of mapped fields.
class ScoreJob < PipelineJob
  SAFETY_PENALTY = 10

  def perform(upload)
    applications = upload.mapping_applications.includes(:mapping_rule).to_a
    recovered = applications.reject { |a| a.mapping_rule.outcome == "classify" }
    unmapped = unmapped_fields(upload)
    checks = upload.check_results.index_by(&:phase)
    after_rate = checks["after_repair"]&.pass_rate
    nonstandard = upload.stats.fetch("nonstandard_property_count", 0)
    base = after_rate || (nonstandard.zero? ? 1.0 : 1.0 - unmapped.size.fdiv(nonstandard))
    safety = unmapped.count { |field| safety_critical?(upload, field) }

    attributes = {
      company: upload.company,
      recovered_props: recovered.size,
      auto_recovered_props: recovered.count { |a| a.mapping_rule.approved_at && a.mapping_rule.approved_at < upload.created_at },
      unmapped_props: unmapped.size,
      unmapped_safety_critical: safety,
      reclassified_elements: upload.elements.where.not(repaired_ifc_class: nil).count,
      ids_pass_rate_before: checks["before_repair"]&.pass_rate,
      ids_pass_rate_after: after_rate,
      score: (base * 100 - SAFETY_PENALTY * safety).clamp(0, 100).round(1),
      is_generated: upload.answer_key.attached?,
      **answer_key_scores(upload)
    }
    (upload.scorecard || upload.build_scorecard).update!(attributes)
    upload.advance!("done")
  end

  private
    def unmapped_fields(upload)
      matcher = LibraryMatcher.for(upload)
      UploadFields.nonstandard(upload).reject { |field| matcher.match(field) }
    end

    def safety_critical?(upload, field)
      SafetyCritical.property?(field.pset_name, field.prop_name) ||
        upload.proposed_rules.where(source_pset: field.pset_name, source_prop: field.prop_name, safety_critical: true).exists?
    end

    def answer_key_scores(upload)
      return { recall: nil, precision: nil } unless upload.answer_key.attached? && upload.repaired_file.attached?
      result = upload.repaired_file.open do |file|
        Integrations.worker.score(file, filename: upload.file_name, answer_key: upload.answer_key.download)
      end
      { recall: result["recall"], precision: result["precision"] }
    end
end
