module Drafters
  # Asks Claude to turn an owner's plain-language rule into the structured rule set that the worker's
  # POST /ids/build turns into IDS (SPEC §11 stretch goal, docs/contracts.md §7b). Sends only the text and
  # candidate names and definitions from the concepts table; never a model file. Logs prompts and responses
  # to log/ai.log.
  class Claude
    IFC_VERSION = "IFC4X3_ADD2".freeze
    RETRYABLE = Proposers::Claude::RETRYABLE

    SYSTEM_PROMPT = <<~PROMPT.freeze
      You write buildingSMART IDS 1.0 rules for IFC 4.3 from an owner's plain-language rule.
      Return a title and one or more specifications. Each specification has a short name, a one-sentence
      description, an applicability entity (and a predefined type, or "") and its requirements.
      A requirement is either a property (pset_name, prop_name and value_type exactly as in the candidates) or
      an entity attribute (name exactly as in the candidates). Use "" for fields that do not apply.
      Use only entities, predefined types, properties and attributes from the candidates. Properties in the
      programme's own set (programme_pset) are allowed when the rule asks for data the standard does not hold.
      cardinality is required unless the text says the data is optional or must not be present (prohibited).
      value is "" when any value is acceptable; otherwise the exact value the text demands, as text.
      If the rule cannot be written with the candidates, return no specifications.
    PROMPT

    REQUIREMENT_SCHEMA = {
      type: "object", additionalProperties: false,
      required: %w[facet pset_name prop_name value_type name cardinality value],
      properties: {
        facet: { type: "string", enum: %w[property attribute] },
        pset_name: { type: "string" }, prop_name: { type: "string" }, value_type: { type: "string" },
        name: { type: "string" },
        cardinality: { type: "string", enum: %w[required optional prohibited] },
        value: { type: "string" }
      }
    }.freeze
    OUTPUT_SCHEMA = {
      type: "object", additionalProperties: false, required: %w[title specifications],
      properties: {
        title: { type: "string" },
        specifications: {
          type: "array",
          items: {
            type: "object", additionalProperties: false,
            required: %w[name description entity predefined_type requirements],
            properties: {
              name: { type: "string" }, description: { type: "string" },
              entity: { type: "string" }, predefined_type: { type: "string" },
              requirements: { type: "array", items: REQUIREMENT_SCHEMA }
            }
          }
        }
      }
    }.freeze

    def initialize(client: nil, model: ENV["CLAUDE_MODEL"].presence || Proposers::Claude::DEFAULT_MODEL, log: AiLog.logger)
      @client = client || Anthropic::Client.new(api_key: ENV.fetch("ANTHROPIC_API_KEY"))
      @model = model
      @log = log
    end

    def proposed_by = "ai"

    # Returns the body of the worker's POST /ids/build.
    def draft(text, programme:)
      prompt = payload(text, programme, DraftCandidates.call(text, programme)).to_json
      @log.info({ event: "ai_request", purpose: "ids_draft", model: @model, prompt: prompt }.to_json)
      message = @client.messages.create(
        model: @model, max_tokens: 4000, system_: SYSTEM_PROMPT,
        messages: [ { role: "user", content: prompt } ],
        output_config: { format: { type: :json_schema, schema: OUTPUT_SCHEMA } }
      )
      answer = message.content.filter_map { |block| block.text if block.type == :text }.join
      @log.info({ event: "ai_response", purpose: "ids_draft", model: @model, stop_reason: message.stop_reason, response: answer }.to_json)
      raise Failed, "Claude stopped before finishing the draft (#{message.stop_reason})." unless message.stop_reason == :end_turn

      body(JSON.parse(answer))
    rescue *RETRYABLE => e
      raise Unavailable, "Claude API: #{e.class}: #{e.message}"
    rescue JSON::ParserError, KeyError, NoMethodError => e
      @log.warn({ event: "ai_response_rejected", purpose: "ids_draft", reason: e.message }.to_json)
      raise Failed, "Claude's draft could not be read."
    end

    private
      def payload(text, programme, candidates)
        types = candidates[:predefined_types].group_by(&:ifc_class).transform_values { |ts| ts.map(&:predefined_type) }
        {
          text: text, ifc_version: IFC_VERSION, programme_pset: "CPset_#{programme.code}",
          entities: candidates[:entities].map do |c|
            { name: c.name, predefined_types: types.fetch(c.name, []), definition: c.definition.to_s.truncate(300) }
          end,
          properties: candidates[:properties].map do |c|
            { pset_name: c.pset_name, prop_name: c.prop_name, value_type: c.value_type, allowed_values: c.allowed_values,
              definition: c.definition.to_s.truncate(200) }.compact
          end,
          attributes: candidates[:attributes].map do |c|
            { entity: c.ifc_class, name: c.attribute_name, value_type: c.value_type, definition: c.definition.to_s.truncate(200) }.compact
          end
        }
      end

      def body(answer)
        specifications = answer.fetch("specifications").map do |s|
          {
            "name" => s.fetch("name"), "description" => s["description"],
            "applicability" => { "entity" => s.fetch("entity"), "predefined_type" => s["predefined_type"].presence },
            "requirements" => s.fetch("requirements").map { |r| requirement(r) }
          }
        end
        raise Failed, "Claude could not write this rule with IFC concepts. Name the element and the data it needs." if specifications.empty?
        { "title" => answer.fetch("title"), "ifc_version" => IFC_VERSION, "specifications" => specifications }
      end

      def requirement(raw)
        names = raw.fetch("facet") == "property" ? raw.slice("pset_name", "prop_name", "value_type") : raw.slice("name")
        { "facet" => raw["facet"], **names, "cardinality" => raw.fetch("cardinality"), "value" => raw["value"].presence }
      end
  end
end
