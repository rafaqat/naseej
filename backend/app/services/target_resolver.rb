# Turns a target reference (concept_id, concept_uri or extension_name) into a Concept the programme may use.
module TargetResolver
  class Invalid < StandardError; end

  module_function

  def resolve!(target, programme:)
    target = target.to_h.stringify_keys
    if target["extension_name"].present?
      return Concept.extension_for!(programme, target["extension_name"])
    end

    scope = Concept.visible_in(programme.id)
    concept =
      if target["concept_id"].present? then scope.find_by(id: target["concept_id"])
      elsif target["concept_uri"].present? then scope.find_by(uri: target["concept_uri"])
      end
    concept || raise(Invalid, "unknown concept #{(target["concept_uri"] || target["concept_id"]).inspect}")
  end
end
