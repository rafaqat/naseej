# Loads the generated reference index (docs/contracts.md §2, §7a) into concepts. Upserts by uri, so it can
# run any number of times.
class ReferenceLoader
  class Missing < StandardError; end
  class Invalid < StandardError; end

  SKIPPED_PREDEFINED_TYPES = %w[USERDEFINED NOTDEFINED].freeze
  COLUMNS = %i[uri source kind name label ifc_class attribute_name predefined_type pset_name prop_name set_kind
               value_type unit_kind si_unit allowed_values applicable applicable_classes supertypes definition
               doc_url set_doc_url bsdd_uri reference_version].freeze

  def initialize(dir)
    @dir = Pathname(dir)
  end

  def call
    psets = read("pset_index.json")
    entities = read("entities.json")
    version = reference_version(psets)
    rows = entities.fetch("entities").flat_map { |e| entity_rows(e) } + psets.fetch("records").map { |r| property_row(r) }
    rows = rows.map { |row| COLUMNS.index_with { nil }.merge(row, source: "ifc", reference_version: version) }
    rows.each_slice(1_000) { |slice| Concept.upsert_all(slice, unique_by: :uri) }
    rows.group_by { |r| r[:kind] }.transform_values(&:size)
  end

  # Loads embeddings.json into concepts.embedding and returns how many concepts got a vector, or nil when
  # the file does not exist. Standard concepts missing from the file lose their old vector.
  def load_embeddings
    path = @dir.join("embeddings.json")
    return nil unless path.exist?

    data = JSON.parse(path.read)
    unless data["dim"] == QueryEmbedding::DIMENSIONS
      raise Invalid, "#{path}: dim is #{data["dim"].inspect}, expected #{QueryEmbedding::DIMENSIONS}"
    end
    Concept.transaction do
      Concept.standard.where.not(embedding: nil).update_all(embedding: nil)
      data.fetch("vectors").each_slice(500).sum { |slice| update_embeddings(slice) }
    end
  end

  private
    def update_embeddings(slice)
      rows = slice.map do |uri, vector|
        unless vector.is_a?(Array) && vector.size == QueryEmbedding::DIMENSIONS && vector.all? { |x| x.is_a?(Numeric) && x.to_f.finite? }
          raise Invalid, "embedding for #{uri} is not #{QueryEmbedding::DIMENSIONS} finite numbers"
        end
        Concept.sanitize_sql_array([ "(?, ?)", uri, "[#{vector.join(",")}]" ])
      end
      Concept.with_connection do |connection|
        connection.exec_update(<<~SQL.squish)
          UPDATE concepts SET embedding = v.embedding::vector
          FROM (VALUES #{rows.join(",")}) AS v(uri, embedding)
          WHERE concepts.uri = v.uri AND concepts.programme_id IS NULL
        SQL
      end
    end

    def read(name)
      path = @dir.join(name)
      raise Missing, "#{path} not found: run make reference first" unless path.exist?
      JSON.parse(path.read)
    end

    def reference_version(psets)
      file = @dir.join("REFERENCE_VERSION")
      return file.read.lines.map(&:strip).compact_blank.join(" ") if file.exist?
      "schema=#{psets["schema"]} ifcopenshell=#{psets["ifcopenshell_version"]}"
    end

    def entity_rows(entity)
      name = entity.fetch("name")
      base = { ifc_class: name, definition: entity["definition"], doc_url: entity["doc_url"], applicable: [], applicable_classes: [] }
      klass = base.merge(uri: entity.fetch("uri"), kind: "class", name: name, label: name, bsdd_uri: entity["bsdd_uri"],
        supertypes: entity.fetch("supertypes", []))
      types = (entity["predefined_types"] || []).without(*SKIPPED_PREDEFINED_TYPES).map do |type|
        base.merge(uri: "#{entity["uri"]}/#{type}", kind: "predefined_type", name: type, label: "#{name} / #{type}",
          predefined_type: type, supertypes: [])
      end
      attributes = (entity["attributes"] || []).map do |attr|
        base.merge(uri: attr.fetch("uri"), kind: "attribute", name: attr["name"], label: "#{name}.#{attr["name"]}",
          attribute_name: attr["name"], value_type: attr["type"], unit_kind: attr["unit_kind"], supertypes: [])
      end
      [ klass, *types, *attributes ]
    end

    def property_row(record)
      applicable = record.fetch("applicable", [])
      {
        uri: record.fetch("uri"), kind: "property", name: record["prop_name"], label: "#{record["pset_name"]}.#{record["prop_name"]}",
        pset_name: record["pset_name"], prop_name: record["prop_name"], set_kind: record["set_kind"],
        value_type: record["value_type"], unit_kind: record["unit_kind"], si_unit: record["si_unit"],
        allowed_values: record["allowed_values"], applicable: applicable,
        applicable_classes: applicable.map { |a| a["ifc_class"] }.uniq, supertypes: [],
        definition: record["definition"], doc_url: record["doc_url"], set_doc_url: record["set_doc_url"], bsdd_uri: record["bsdd_uri"]
      }
    end
end
