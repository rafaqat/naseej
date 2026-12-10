# The review screen's data (GET /review): proposed rules of a programme grouped by source key, with
# the uploads waiting on them, how many elements carry the field, and each rule on sample values.
module ReviewQueue
  module_function

  def call(programme)
    rules = MappingRule.where(programme: programme, status: "proposed").includes(:approved_by).to_a
    return [] if rules.empty?

    proposals = MappingProposal.where(mapping_rule_id: rules.map(&:id)).order(:created_at).to_a.group_by(&:mapping_rule_id)
    serialized = ApiJson.mapping_rules(rules).index_by { |r| r[:id] }

    rules.group_by(&:source_key).map do |key, group_rules|
      upload_ids = group_rules.flat_map { |r| proposals.fetch(r.id, []).map(&:upload_id) }.uniq
      classes, count = usage(key, upload_ids)
      ranked = group_rules.map do |rule|
        first = proposals.fetch(rule.id, []).min_by(&:rank)
        { rank: first&.rank || 1, rule: serialized.fetch(rule.id), samples: first&.samples || [] }
      end
      {
        key: Digest::SHA256.hexdigest(key.to_json)[0, 16], source: key,
        element_count: count, ifc_classes: classes, upload_ids: upload_ids,
        proposals: ranked.sort_by { |p| [ p[:rank], -p[:rule][:confidence] ] }
      }
    end.sort_by { |g| [ g[:source][:source_pset], g[:source][:source_prop] ] }
  end

  def usage(key, upload_ids)
    scope = Element.joins(:property_values).where(upload_id: upload_ids)
      .where(property_values: { pset_name: key[:source_pset], prop_name: key[:source_prop], unit: key[:source_unit] })
    scope = scope.where(ifc_class: key[:applies_to_ifc_class]) if key[:applies_to_ifc_class]
    [ scope.distinct.pluck(:ifc_class).sort, scope.distinct.count(:id) ]
  end
end
