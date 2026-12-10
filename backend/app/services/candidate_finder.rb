# Picks 10-20 reference concepts an AI proposal may choose from (SPEC §8 step 3, docs/decisions.md):
# pg_trgm similarity on names plus full-text rank on definitions plus, when concept embeddings are loaded,
# cosine similarity to the group's embedded text. Candidates are filtered by the element class and its
# supertypes. Proxies carry no reliable class, so their property candidates are not filtered by class.
class CandidateFinder
  LIMIT = 20
  CLASS_LIMIT = 6

  def self.call(group, programme)
    new(group, programme).call
  end

  def initialize(group, programme)
    @group = group
    @programme = programme
    @proxy = group.ifc_classes.include?(Concept::PROXY_CLASS)
  end

  def call
    vector = QueryEmbedding.call(embedding_text)
    classes = ranked(class_scope, [ *@group.samples.map(&:to_s), @group.source_prop ].join(" "), vector).limit(CLASS_LIMIT).to_a
    properties = ranked(property_scope, words(@group.source_prop), vector).limit(LIMIT - classes.size).to_a
    properties + classes
  end

  private
    def property_scope
      scope = Concept.visible_in(@programme.id).where(kind: %w[property attribute])
      return scope if @proxy
      chain = class_chain
      scope.where("concepts.applicable_classes && ARRAY[?]::varchar[]", chain)
        .or(scope.where(kind: "attribute", ifc_class: chain))
        .or(scope.where.not(programme_id: nil))
    end

    def class_scope
      scope = Concept.standard.where(kind: %w[class predefined_type]).where.not("concepts.kind = 'class' AND concepts.name LIKE '%Type'")
      @proxy ? scope : scope.where(ifc_class: @group.ifc_classes)
    end

    def class_chain
      supertypes = Concept.standard.where(kind: "class", name: @group.ifc_classes).pluck(:supertypes).flatten
      (@group.ifc_classes + supertypes).uniq
    end

    def ranked(scope, text, vector)
      query = words(text)
      tsquery = query.split.map { |w| w.gsub(/[^\p{Alnum}]/, "") }.compact_blank.join(" OR ")
      score = Concept.sanitize_sql_array([
        "GREATEST(similarity(concepts.name, :q), word_similarity(:q, concepts.label)) + " \
        "ts_rank(concepts.definition_tsv, websearch_to_tsquery('english', :tsq)) + #{QueryEmbedding::SIMILARITY_SQL}",
        { q: query, tsq: tsquery, embedding: QueryEmbedding.bind(vector) }
      ])
      scope.order(Arel.sql("#{score} DESC"), :uri)
    end

    # "Mechanical Cooling kW Mfr 35.0": what the field is called, where it sits, and what it holds.
    def embedding_text
      [ words(@group.source_pset), words(@group.source_prop), *@group.samples.map(&:to_s) ].join(" ").squish
    end

    # "Cooling_kW_Mfr" -> "Cooling kW Mfr"; "LoadBearing_YN" -> "Load Bearing YN"
    def words(text)
      text.to_s.gsub(/([a-z])([A-Z])/, '\1 \2').tr("_-", "  ").squish
    end
end
