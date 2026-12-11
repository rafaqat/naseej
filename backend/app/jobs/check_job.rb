# Runs the programme's active IDS and the baseline hygiene IDS on the original and the repaired file
# (SPEC §8 step 6). Only programme failures make an element "failing"; issue_count counts both.
class CheckJob < PipelineJob
  def perform(upload)
    upload.advance!("checking")
    rule_sets = [ upload.programme.active_rule_set, RuleSet.active_baseline ].compact
    upload.check_results.where.not(rule_set: rule_sets).destroy_all
    after = rule_sets.map do |rule_set|
      ids = rule_set.ids_file.download
      check(upload, rule_set, "before_repair", upload.original_file, ids)
      check(upload, rule_set, "after_repair", upload.repaired_file, ids)
    end
    count_issues(upload, after)
    ScoreJob.perform_later(upload)
  end

  private
    def check(upload, rule_set, phase, attachment, ids)
      result = attachment.open { |file| Integrations.worker.validate(file, filename: upload.file_name, ids: ids, bcf: true) }
      specifications = result.fetch("specifications")
      record = upload.check_results.find_or_initialize_by(rule_set: rule_set, phase: phase)
      record.update!(
        passed: result.fetch("passed"), failed: result.fetch("failed"), pass_rate: result.fetch("pass_rate"),
        specifications: specifications.map { |s| s.slice("name", "status", "applicable", "passed", "failed") },
        failures: specifications.flat_map do |s|
          Array(s["failures"]).map { |f| { "global_id" => f["global_id"], "specification" => s["name"], "reason" => f["reason"] } }
        end
      )
      record.report.attach(io: StringIO.new(result.fetch("report", {}).to_json), filename: "#{file_stem(rule_set, phase)}.json",
        content_type: "application/json", identify: false)
      attach_bcf(record, upload, phase, result["bcf_b64"])
      record
    end

    def attach_bcf(record, upload, phase, bcf_b64)
      if bcf_b64.present?
        record.bcf.attach(io: StringIO.new(Base64.decode64(bcf_b64)), filename: "#{File.basename(upload.file_name, ".*")}.#{file_stem(record.rule_set, phase)}.bcf",
          content_type: "application/octet-stream", identify: false)
      elsif record.bcf.attached?
        record.bcf.purge
      end
    end

    def file_stem(rule_set, phase)
      rule_set.baseline? ? "baseline.#{phase}" : phase
    end

    def count_issues(upload, after)
      issues = after.flat_map { |r| r.failures.map { |f| [ f["global_id"], r.rule_set_id, f["specification"] ] } }.uniq
      counts = issues.group_by(&:first).transform_values(&:size)
      failing = after.reject { |r| r.rule_set.baseline? }.flat_map { |r| r.failures.map { |f| f["global_id"] } }
      upload.elements.update_all(issue_count: 0, fails_programme_rules: false)
      counts.group_by(&:last).each do |count, pairs|
        upload.elements.where(global_id: pairs.map(&:first)).update_all(issue_count: count)
      end
      upload.elements.where(global_id: failing.uniq).update_all(fails_programme_rules: true)
    end
end
