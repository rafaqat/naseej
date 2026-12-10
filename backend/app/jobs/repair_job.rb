class RepairJob < PipelineJob
  def perform(upload)
    upload.advance!("repairing")
    plan = RepairPlan.build(upload)
    result = upload.original_file.open { |file| Integrations.worker.repair(file, filename: upload.file_name, plan: plan) }
    elements = Element.where(upload_id: upload.id).index_by(&:global_id)
    rule_ids = plan[:operations].map { |op| op[:rule_id] }.to_set

    Upload.transaction do
      MappingApplication.where(upload_id: upload.id).delete_all
      upload.elements.where.not(repaired_ifc_class: nil).update_all(repaired_ifc_class: nil, repaired_predefined_type: nil)
      now = Time.current
      applications = result.fetch("applied").filter_map do |applied|
        element = elements[applied["global_id"]]
        next unless element && rule_ids.include?(applied["rule_id"])
        reclassify(element, applied["after"])
        { upload_id: upload.id, element_id: element.id, mapping_rule_id: applied["rule_id"],
          before: applied["before"] || {}, after: applied["after"] || [], applied_at: now }
      end
      MappingApplication.insert_all!(applications) if applications.any?

      upload.repaired_file.attach(
        io: StringIO.new(Base64.decode64(result.fetch("file_b64"))),
        filename: "#{File.basename(upload.file_name, ".*")}.repaired.ifc", content_type: "application/octet-stream",
        identify: false
      )
      upload.merge_stats!(result.fetch("stats", {}).slice("elements_changed", "properties_written", "elements_reclassified")
        .merge("skipped_count" => result.fetch("skipped", []).size))
    end
    CheckJob.perform_later(upload)
  end

  private
    def reclassify(element, after)
      target = Array(after).find { |a| a["kind"] == "class" }
      element.update!(repaired_ifc_class: target["ifc_class"], repaired_predefined_type: target["predefined_type"]) if target
    end
end
