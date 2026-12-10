# Unmatched fields grouped by (source pset, source prop, source unit) for one AI call (SPEC §8 step 3).
ProposalGroup = Data.define(:id, :source_tool, :source_pset, :source_prop, :source_unit, :ifc_classes,
                            :samples, :element_count) do
  def self.build(fields, source_tool:)
    fields.group_by(&:group_key).each_with_index.map do |((pset, prop, unit), group_fields), index|
      new(
        id: "g#{index + 1}", source_tool: source_tool, source_pset: pset, source_prop: prop, source_unit: unit,
        ifc_classes: group_fields.map(&:ifc_class).uniq.sort,
        samples: group_fields.map(&:value).reject(&:nil?).uniq.first(3),
        element_count: group_fields.map(&:element_id).uniq.size
      )
    end
  end

  def source_key
    {
      source_tool: source_tool, source_manufacturer: nil, source_pset: source_pset, source_prop: source_prop,
      source_unit: source_unit, applies_to_ifc_class: ifc_classes.one? ? ifc_classes.first : nil
    }
  end
end
