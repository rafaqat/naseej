# The closed list of value transforms (docs/contracts.md §3). The worker runs them; Rails only checks
# that a chain names known transforms with well-formed arguments and a unit pair it can convert.
module Transforms
  class Invalid < StandardError; end

  NAMES = %w[trim parse_number parse_bool unit enum_map split match format].freeze

  UNIT_FAMILIES = {
    "length" => %w[mm cm m km in ft],
    "area" => %w[mm2 cm2 m2 ft2],
    "volume" => %w[l m3 ft3],
    "mass" => %w[g kg t lb],
    "power" => %w[W kW MW BTU/h TR],
    "time" => %w[s min h],
    "temperature" => %w[C K F],
    "pressure" => %w[Pa kPa bar psi],
    "volumetricflowrate" => %w[l/s m3/s m3/h]
  }.freeze
  UNIT_FAMILY = UNIT_FAMILIES.flat_map { |family, units| units.map { |u| [ u, family ] } }.to_h.freeze

  module_function

  # Returns the chain with string keys, or raises Invalid naming the first problem.
  def check!(chain, source_unit: nil, concept: nil)
    raise Invalid, "transforms must be a list" unless chain.is_a?(Array)
    chain.map do |step|
      step = step.to_h.deep_stringify_keys
      name = step["name"]
      args = step.fetch("args", {})
      raise Invalid, "unknown transform #{name.inspect}" unless NAMES.include?(name)
      raise Invalid, "#{name}: args must be an object" unless args.is_a?(Hash)
      check_args!(name, args, source_unit: source_unit, concept: concept)
      { "name" => name, "args" => args }
    end
  end

  def check_args!(name, args, source_unit:, concept:)
    case name
    when "unit" then check_unit!(args, source_unit: source_unit, concept: concept)
    when "enum_map" then check_enum_map!(args, concept: concept)
    when "split"
      require_string!(name, args, "pattern")
      raise Invalid, "split: group must be a positive integer" unless args["group"].is_a?(Integer) && args["group"].positive?
    when "match" then require_string!(name, args, "pattern")
    when "format"
      require_string!(name, args, "template")
      raise Invalid, "format: template must contain {} once" unless args["template"].scan("{}").size == 1
    end
  end

  def check_unit!(args, source_unit:, concept:)
    from, to = args.values_at("from", "to")
    from_family, to_family = UNIT_FAMILY[from], UNIT_FAMILY[to]
    raise Invalid, "unit: no known conversion from #{from.inspect} to #{to.inspect}" unless from_family && from_family == to_family
    raise Invalid, "unit: source unit is #{source_unit}, not #{from}" if source_unit.present? && source_unit != from
    if concept&.unit_kind.present? && concept.unit_kind != to_family
      raise Invalid, "unit: #{concept.uri} is a #{concept.unit_kind} value, not #{to_family}"
    end
  end

  def check_enum_map!(args, concept:)
    map = args["map"]
    raise Invalid, "enum_map: map must be an object of strings" unless map.is_a?(Hash) && map.values.all?(String)
    allowed = concept&.allowed_values
    return if allowed.blank?
    outside = (map.values + [ args["default"] ].compact) - allowed
    raise Invalid, "enum_map: #{outside.join(", ")} not allowed for #{concept.uri}" if outside.any?
  end

  def require_string!(name, args, key)
    raise Invalid, "#{name}: #{key} must be a non-empty string" unless args[key].is_a?(String) && args[key].present?
  end
end
