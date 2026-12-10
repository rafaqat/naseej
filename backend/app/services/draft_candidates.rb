# Reference concepts for a plain-language rule (SPEC §11 stretch goal), so Claude drafts IDS only from real
# IFC names: the entities whose names or definitions match the text, their predefined types, and the
# properties and attributes that apply to them, each ranked against the text.
class DraftCandidates
  ENTITY_LIMIT = 8
  PROPERTY_LIMIT = 40
  ATTRIBUTE_LIMIT = 15

  # How well the concept's name, split at capitals ("FireRating" -> "Fire Rating"), appears in the text,
  # plus full-text rank on its definition and, when embeddings are loaded, cosine similarity.
  SCORES = {
    entity: "regexp_replace(regexp_replace(concepts.name, '^Ifc', ''), '([a-z])([A-Z])', '\\1 \\2', 'g')",
    property: "regexp_replace(concepts.prop_name, '([a-z])([A-Z])', '\\1 \\2', 'g')",
    attribute: "regexp_replace(concepts.attribute_name, '([a-z])([A-Z])', '\\1 \\2', 'g')"
  }.transform_values do |name|
    "word_similarity(#{name}, :text) + ts_rank(concepts.definition_tsv, websearch_to_tsquery('english', :tsq)) + " \
      "#{QueryEmbedding::SIMILARITY_SQL}"
  end.freeze

  def self.call(text, programme)
    new(text, programme).call
  end

  def initialize(text, programme)
    @text = text
    @programme = programme
    @vector = QueryEmbedding.call(text)
  end

  # Returns { entities:, predefined_types:, properties:, attributes: }, each a list of Concepts.
  def call
    entities = ranked(Concept.standard.where(kind: "class").where.not("concepts.name LIKE '%Type'"), :entity).limit(ENTITY_LIMIT).to_a
    names = entities.map(&:name)
    chain = (names + entities.flat_map(&:supertypes)).uniq
    properties = Concept.visible_in(@programme.id).where(kind: "property")
    properties = properties.where("concepts.applicable_classes && ARRAY[?]::varchar[]", chain).or(properties.where.not(programme_id: nil))
    {
      entities: entities,
      predefined_types: Concept.standard.where(kind: "predefined_type", ifc_class: names).order(:ifc_class, :name).to_a,
      properties: ranked(properties, :property).limit(PROPERTY_LIMIT).to_a,
      attributes: ranked(Concept.standard.where(kind: "attribute", ifc_class: chain), :attribute).limit(ATTRIBUTE_LIMIT).to_a
    }
  end

  private
    def ranked(scope, kind)
      score = Concept.sanitize_sql_array([ SCORES.fetch(kind),
        { text: @text, tsq: @text.scan(/\p{Alnum}+/).join(" OR "), embedding: QueryEmbedding.bind(@vector) } ])
      scope.order(Arel.sql("#{score} DESC"), :uri)
    end
end
