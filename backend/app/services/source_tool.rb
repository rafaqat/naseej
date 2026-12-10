# Normalises the authoring tool named in an IFC header to the source_tool family (docs/contracts.md §4).
module SourceTool
  PATTERNS = {
    "revit" => /revit/i,
    "archicad" => /archicad/i,
    "tekla" => /tekla/i,
    "allplan" => /allplan/i,
    "civil3d" => /civil\s*3d/i,
    "sketchup" => /sketchup/i,
    "ifcopenshell" => /ifcopenshell/i
  }.freeze

  def self.normalise(*names)
    text = names.compact.join(" ")
    PATTERNS.find { |_, pattern| pattern.match?(text) }&.first || "other"
  end
end
