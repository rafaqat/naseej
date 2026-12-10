module SafetyCritical
  CONFIG = YAML.load_file(Rails.root.join("config/safety_critical.yml")).freeze
  NAME_WORDS = CONFIG.fetch("property_name_contains").freeze
  COMMON_PSET = Regexp.new(CONFIG.dig("common_psets", "pset_pattern"))
  COMMON_WORDS = CONFIG.dig("common_psets", "property_name_contains").freeze
  CLASSES = CONFIG.fetch("classes").to_set.freeze

  module_function

  def property?(pset_name, prop_name)
    return false if prop_name.blank?
    return true if NAME_WORDS.any? { |w| prop_name.include?(w) }
    COMMON_PSET.match?(pset_name.to_s) && COMMON_WORDS.any? { |w| prop_name.include?(w) }
  end

  def concept?(concept)
    case concept.kind
    when "property" then property?(concept.pset_name, concept.prop_name)
    when "class", "predefined_type" then CLASSES.include?(concept.ifc_class)
    else false
    end
  end
end
