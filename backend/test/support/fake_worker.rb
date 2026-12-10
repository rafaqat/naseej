# Stands in for the IFC worker (docs/contracts.md §5). It serves DemoModel parse responses and records
# every request so tests can assert what Rails sent.
class FakeWorker
  REPAIRED_MARK = "/* repaired by FakeWorker */".freeze

  attr_reader :requests
  attr_accessor :parse_error

  def initialize
    @requests = Hash.new { |h, k| h[k] = [] }
    @parsed = {}
  end

  def parse(file, filename:)
    @requests[:parse] << { filename: filename, content: file.read }
    raise parse_error if parse_error
    @parsed[filename] = DemoModel.parse_response(filename)["elements"].index_by { |e| e["global_id"] }
    DemoModel.parse_response(filename)
  end

  def preview(items)
    @requests[:preview] << items
    { "items" => items.map do |item|
      names = item[:transforms].map { |t| t["name"] || t[:name] }.join("|")
      { "id" => item[:id], "results" => item[:values].map { |v| { "before" => v, "after" => "#{names}(#{v})", "error" => nil } } }
    end }
  end

  def repair(file, filename:, plan:)
    @requests[:repair] << plan
    applied = []
    skipped = []
    plan[:operations].each do |op|
      value = source_value(filename, op)
      if op[:targets].any? { |t| t[:kind] == "class" && !Regexp.new(t[:transforms].first["args"]["pattern"], Regexp::IGNORECASE).match?(value.to_s) }
        skipped << { "global_id" => op[:global_id], "rule_id" => op[:rule_id], "reason" => "match: no match" }
        next
      end
      applied << {
        "global_id" => op[:global_id], "rule_id" => op[:rule_id],
        "before" => { "pset_name" => op[:source][:pset_name], "prop_name" => op[:source][:prop_name], "value" => value },
        "after" => op[:targets].map { |t| t.except(:transforms).transform_keys(&:to_s).merge("value" => "repaired") }
      }
    end
    {
      "file_b64" => Base64.strict_encode64("#{file.read}#{REPAIRED_MARK}\n"),
      "applied" => applied, "skipped" => skipped,
      "stats" => { "elements_changed" => applied.map { |a| a["global_id"] }.uniq.size, "properties_written" => applied.size,
                   "elements_reclassified" => applied.count { |a| a["after"].any? { |t| t["kind"] == "class" } } }
    }
  end

  def validate(file, filename:, ids:)
    repaired = file.read.include?(REPAIRED_MARK)
    @requests[:validate] << { repaired: repaired, ids: ids }
    elements = @parsed.fetch(filename, {}).values
    failures = repaired ? [] : elements.select { |e| e["ifc_class"] == "IfcDoor" }.map { |e| { "global_id" => e["global_id"], "ifc_class" => "IfcDoor", "reason" => "The property set does not exist" } }
    applicable = elements.count { |e| e["ifc_class"] == "IfcDoor" }
    passed = repaired ? applicable : 0
    {
      "passed" => passed + 1, "failed" => failures.size, "pass_rate" => (passed + 1).fdiv(passed + 1 + failures.size).round(3),
      "specifications" => [
        { "name" => "Doors have a fire rating", "status" => failures.empty?, "applicable" => applicable, "passed" => passed,
          "failed" => failures.size, "failures" => failures },
        { "name" => "Slabs declare load bearing", "status" => true, "applicable" => 1, "passed" => 1, "failed" => 0, "failures" => [] }
      ],
      "report" => { "title" => "fake" }
    }
  end

  def score(file, filename:, answer_key:)
    @requests[:score] << { answer_key: answer_key }
    { "recall" => 0.92, "precision" => 0.97, "by_damage_type" => {} }
  end

  private
    def source_value(filename, op)
      element = @parsed.fetch(filename).fetch(op[:global_id])
      element["properties"].find { |p| p["pset_name"] == op[:source][:pset_name] && p["prop_name"] == op[:source][:prop_name] }&.dig("value")
    end
end
