# A checked rule body: outcome plus targets, each a Concept with a transform chain.
# Built from an AI answer or from an engineer's correction; both pass the same checks.
class RuleDefinition < Data.define(:outcome, :targets, :confidence, :rationale)
  class Invalid < StandardError; end

  TARGET_KINDS = {
    "property" => %w[property attribute],
    "transform" => %w[property attribute],
    "classify" => %w[class predefined_type],
    "extension" => %w[property]
  }.freeze
  SINGLE_TARGET = %w[property extension].freeze

  def self.no_match(rationale, confidence: 0.0)
    new(outcome: "no_match", targets: [], confidence: confidence, rationale: rationale)
  end

  # raw: { "outcome", "targets" => [{ concept_id | concept_uri | extension_name, "transforms" }], "confidence", "rationale" }
  def self.check!(raw, programme:, source_unit:)
    raw = raw.to_h.deep_stringify_keys
    outcome = raw["outcome"]
    raise Invalid, "unknown outcome #{outcome.inspect}" unless MappingRule::OUTCOMES.include?(outcome)
    confidence = raw["confidence"].to_f.clamp(0.0, 1.0)
    return new(outcome: outcome, targets: [], confidence: confidence, rationale: raw["rationale"]) if outcome.in?(%w[keep no_match])

    raw_targets = Array(raw["targets"])
    raise Invalid, "#{outcome} needs at least one target" if raw_targets.empty?
    raise Invalid, "#{outcome} takes exactly one target" if SINGLE_TARGET.include?(outcome) && raw_targets.size > 1
    targets = raw_targets.map do |t|
      concept = TargetResolver.resolve!(t, programme: programme)
      check_kind!(outcome, concept)
      { concept: concept, transforms: Transforms.check!(t.fetch("transforms", []), source_unit: source_unit, concept: concept) }
    end
    new(outcome: outcome, targets: targets, confidence: confidence, rationale: raw["rationale"])
  rescue Transforms::Invalid, TargetResolver::Invalid, ArgumentError => e
    raise Invalid, e.message
  end

  def self.check_kind!(outcome, concept)
    raise Invalid, "#{outcome} cannot target the #{concept.kind} #{concept.uri}" unless TARGET_KINDS.fetch(outcome).include?(concept.kind)
    raise Invalid, "#{concept.uri} is a programme extension; use the extension outcome" if outcome != "extension" && concept.extension?
    raise Invalid, "#{concept.uri} is not a programme extension" if outcome == "extension" && !concept.extension?
  end

  def safety_critical?
    targets.any? { |t| t[:concept].safety_critical? }
  end

  def stored_targets
    targets.map { |t| { "concept_id" => t[:concept].id, "transforms" => t[:transforms] } }
  end

  def rule_attributes
    { outcome: outcome, targets: stored_targets, confidence: confidence, rationale: rationale, safety_critical: safety_critical? }
  end
end
