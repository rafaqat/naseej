# Runs the programme's active IDS on the original and the repaired file (SPEC §8 step 6).
class CheckJob < PipelineJob
  def perform(upload)
    upload.advance!("checking")
    rule_set = upload.programme.active_rule_set
    if rule_set
      ids = rule_set.ids_file.download
      check(upload, rule_set, "before_repair", upload.original_file, ids)
      after = check(upload, rule_set, "after_repair", upload.repaired_file, ids)
      count_issues(upload, after)
    end
    ScoreJob.perform_later(upload)
  end

  private
    def check(upload, rule_set, phase, attachment, ids)
      result = attachment.open { |file| Integrations.worker.validate(file, filename: upload.file_name, ids: ids) }
      specifications = result.fetch("specifications")
      record = upload.check_results.find_or_initialize_by(phase: phase)
      record.update!(
        rule_set: rule_set, passed: result.fetch("passed"), failed: result.fetch("failed"),
        pass_rate: result.fetch("pass_rate"),
        specifications: specifications.map { |s| s.slice("name", "status", "applicable", "passed", "failed") },
        failures: specifications.flat_map do |s|
          Array(s["failures"]).map { |f| { "global_id" => f["global_id"], "specification" => s["name"], "reason" => f["reason"] } }
        end
      )
      record.report.attach(io: StringIO.new(result.fetch("report", {}).to_json), filename: "#{phase}.json",
        content_type: "application/json", identify: false)
      record
    end

    def count_issues(upload, result)
      counts = result.failures.group_by { |f| f["global_id"] }.transform_values { |fs| fs.map { |f| f["specification"] }.uniq.size }
      upload.elements.update_all(issue_count: 0)
      counts.group_by(&:last).each do |count, pairs|
        upload.elements.where(global_id: pairs.map(&:first)).update_all(issue_count: count)
      end
    end
end
