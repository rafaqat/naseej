# Stands in for the IFC worker (docs/contracts.md §5). It serves DemoModel parse responses and records
# every request so tests can assert what Rails sent.
class FakeWorker
  REPAIRED_MARK = "/* repaired by FakeWorker */".freeze

  BCF = "PK fake bcf zip".b.freeze
  BASELINE_TITLE = "Baseline model hygiene".freeze
  DIMENSIONS = 384

  attr_reader :requests, :embeddings
  attr_accessor :parse_error, :embed_error

  def initialize
    @requests = Hash.new { |h, k| h[k] = [] }
    @parsed = {}
    @built = {}
    @embeddings = {}
  end

  # A unit vector along one axis; texts without a set vector point along the last axis.
  def self.axis(index)
    Array.new(DIMENSIONS, 0.0).tap { |v| v[index] = 1.0 }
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

  def validate(file, filename:, ids:, bcf: false)
    repaired = file.read.include?(REPAIRED_MARK)
    @requests[:validate] << { repaired: repaired, ids: ids, bcf: bcf }
    elements = @parsed.fetch(filename, {}).values
    return hygiene(elements, bcf) if ids.include?(BASELINE_TITLE)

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
      "report" => { "title" => "fake" },
      **(bcf ? { "bcf_b64" => Base64.strict_encode64(BCF) } : {})
    }
  end

  def ids_check(xml)
    @requests[:ids_check] << xml
    return @built.fetch(xml) if @built.key?(xml)
    names = xml.scan(/<(?:\w+:)?specification\b[^>]*\bname="([^"]*)"/).flatten
    valid = xml.match?(/<(\w+:)?ids[\s>]/) && names.any?
    { "valid" => valid, "errors" => valid ? [] : [ "1:0: Element 'html': No matching global declaration available for the validation root." ],
      "ifc_versions" => [ "IFC4X3_ADD2" ],
      "specifications" => names.map { |n| { "name" => n, "applicability" => "IfcDoor", "requirements" => [] } } }
  end

  def ids_build(draft)
    draft = draft.deep_stringify_keys
    @requests[:ids_build] << draft
    specs = draft.fetch("specifications")
    xml = %(<ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info><ids:title>#{ERB::Util.h(draft["title"])}</ids:title></ids:info><ids:specifications>) +
      specs.map { |s| %(<ids:specification name="#{ERB::Util.h(s["name"])}" ifcVersion="#{draft["ifc_version"]}"/>) }.join +
      "</ids:specifications></ids:ids>"
    @built[xml] = { "valid" => true, "errors" => [], "ifc_versions" => [ draft["ifc_version"] ],
                    "specifications" => specs.map { |s| summary(s) } }
    { "xml" => xml, "valid" => true, "errors" => [] }
  end

  def embed(texts)
    @requests[:embed] << texts
    raise embed_error if embed_error
    { "model" => "BAAI/bge-small-en-v1.5", "dim" => DIMENSIONS,
      "vectors" => texts.map { |t| embeddings.fetch(t) { self.class.axis(DIMENSIONS - 1) } } }
  end

  def score(file, filename:, answer_key:)
    @requests[:score] << { answer_key: answer_key }
    { "recall" => 0.92, "precision" => 0.97, "by_damage_type" => {} }
  end

  private
    # Repair writes no descriptions, so every element fails the same hygiene rule before and after repair.
    def hygiene(elements, bcf)
      failures = elements.map { |e| { "global_id" => e["global_id"], "ifc_class" => e["ifc_class"], "reason" => "The required attribute Description is empty" } }
      {
        "passed" => 1, "failed" => failures.size, "pass_rate" => 1.fdiv(1 + failures.size).round(3),
        "specifications" => [
          { "name" => "Project has a name", "status" => true, "applicable" => 1, "passed" => 1, "failed" => 0, "failures" => [] },
          { "name" => "Elements have descriptions", "status" => false, "applicable" => failures.size, "passed" => 0,
            "failed" => failures.size, "failures" => failures }
        ],
        "report" => { "title" => BASELINE_TITLE },
        **(bcf ? { "bcf_b64" => Base64.strict_encode64(BCF) } : {})
      }
    end

    def summary(spec)
      applicability = spec["applicability"].values_at("entity", "predefined_type").compact.join(".")
      requirements = spec["requirements"].map do |r|
        name = r["facet"] == "property" ? "#{r["pset_name"]}.#{r["prop_name"]} (#{r["value_type"]})" : r["name"]
        "#{name} #{r["cardinality"]}"
      end
      { "name" => spec["name"], "applicability" => applicability, "requirements" => requirements }
    end

    def source_value(filename, op)
      element = @parsed.fetch(filename).fetch(op[:global_id])
      element["properties"].find { |p| p["pset_name"] == op[:source][:pset_name] && p["prop_name"] == op[:source][:prop_name] }&.dig("value")
    end
end
