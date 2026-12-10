# Finds the approved library rule for a non-standard field (SPEC §6 library key, §8 step 2).
# A rule matches when pset, property and unit are equal, and tool, manufacturer and class are equal
# where the rule sets them. The most specific match wins; a programme's own rule beats a global one.
# A safety-critical rule is reused only inside the programme that approved it.
class LibraryMatcher
  def self.for(upload)
    rules = MappingRule.where(status: "approved", programme_id: [ nil, upload.programme_id ])
    new(programme_id: upload.programme_id, source_tool: upload.source_tool, rules: rules)
  end

  def initialize(programme_id:, source_tool:, rules:)
    @programme_id = programme_id
    @source_tool = source_tool
    @index = rules.select { |r| eligible?(r) }.group_by { |r| [ r.source_pset, r.source_prop, r.source_unit ] }
  end

  def match(field)
    candidates = @index.fetch([ field.pset_name, field.prop_name, field.unit ], [])
    candidates.select { |r| fits?(r, field) }.max_by { |r| rank(r) }
  end

  private
    def eligible?(rule)
      !rule.safety_critical || rule.programme_id == @programme_id
    end

    def fits?(rule, field)
      optional_equal?(rule.source_tool, @source_tool) &&
        optional_equal?(rule.source_manufacturer, field.manufacturer) &&
        optional_equal?(rule.applies_to_ifc_class, field.ifc_class)
    end

    def optional_equal?(rule_value, value)
      rule_value.nil? || rule_value == value
    end

    def rank(rule)
      specificity = [ rule.source_tool, rule.source_manufacturer, rule.applies_to_ifc_class ].count(&:present?)
      [ specificity, rule.programme_id ? 1 : 0, rule.approved_at.to_f ]
    end
end
