class ParseJob < PipelineJob
  ELEMENT_FIELDS = %w[global_id ifc_class predefined_type object_type name type_global_id type_class type_name
                      storey manufacturer].freeze

  def perform(upload)
    upload.advance!("parsing")
    result = upload.original_file.open { |file| Integrations.worker.parse(file, filename: upload.file_name) }
    header = result.fetch("header")
    standard = Concept.standard_property_pairs

    Upload.transaction do
      Element.where(upload_id: upload.id).delete_all
      rows = result.fetch("elements")
      ids = insert_elements(upload, rows)
      values = rows.flat_map do |row|
        row.fetch("properties").map { |p| property_row(ids.fetch(row["global_id"]), p, standard) }
      end
      values.each_slice(5_000) { |slice| PropertyValue.insert_all!(slice) }

      upload.update!(
        ifc_schema: header["schema"], authoring_tool: header["authoring_tool"], schema_check: header["schema_check"],
        source_tool: SourceTool.normalise(header["originating_system"], header["application"], header["authoring_tool"]),
        stats: {
          "element_count" => rows.size, "property_count" => values.size,
          "nonstandard_property_count" => values.count { |v| !v[:is_standard] }
        }
      )
    end
    MapJob.perform_later(upload)
  end

  private
    def insert_elements(upload, rows)
      return {} if rows.empty?
      Element.insert_all!(rows.map { |r| r.slice(*ELEMENT_FIELDS).merge("upload_id" => upload.id) },
        returning: %w[id global_id]).rows.to_h { |id, global_id| [ global_id, id ] }
    end

    def property_row(element_id, prop, standard)
      {
        element_id: element_id, pset_name: prop["pset_name"], prop_name: prop["prop_name"], value: prop["value"],
        unit: prop["unit"], value_type: prop["value_type"], source: prop["source"], set_kind: prop["set_kind"] || "pset",
        is_standard: standard.include?([ prop["pset_name"], prop["prop_name"] ])
      }
    end
end
