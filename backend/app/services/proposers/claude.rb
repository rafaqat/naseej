module Proposers
  # Asks Claude for mapping proposals (SPEC §8 step 3, §13). Sends only field names, units, at most three
  # sample values, the IFC classes and candidate concepts; never a file. Logs prompts and responses to
  # log/ai.log. The answers are checked by RuleDefinition before anything is stored.
  class Claude
    BATCH_SIZE = 25
    DEFAULT_MODEL = "claude-sonnet-5-5".freeze
    RETRYABLE = [ Anthropic::Errors::APIConnectionError, Anthropic::Errors::RateLimitError,
                  Anthropic::Errors::InternalServerError ].freeze

    SYSTEM_PROMPT = <<~PROMPT.freeze
      You map non-standard IFC properties from contractor models to the IFC 4.3 reference model.
      For each group, choose exactly one outcome:
      - property: the field is one standard property or entity attribute; value unchanged apart from a unit conversion.
      - classify: the field says what the element is; target a class or predefined-type concept.
      - transform: the value must be converted, normalised or split before it fits; one or more targets.
      - extension: no standard home; give extension_name, a short kebab-case name such as "asset-tag".
      - keep: tool housekeeping or a duplicate of data already present; no targets.
      - no_match: nothing fits, or you are unsure. Prefer no_match to a guess.
      Targets must use a concept_uri from that group's candidates. Use "" for fields that do not apply.
      Transforms run left to right. Allowed names and args (args_json is a JSON object as a string):
      trim {}; parse_number {}; parse_bool {}; unit {"from","to"}; enum_map {"map":{...},"default"?};
      split {"pattern": regex, "group": 1-based int}; match {"pattern": case-insensitive regex}; format {"template": "...{}..."}.
      Units: length mm cm m km in ft; area mm2 cm2 m2 ft2; volume l m3 ft3; mass g kg t lb; power W kW MW BTU/h TR;
      time s min h; temperature C K F; pressure Pa kPa bar psi; flow l/s m3/s m3/h. Never convert across families.
      A classify target must start with a match step whose pattern accepts only values that name that class.
      Field names may be in any language, including Arabic, German, Norwegian or Finnish.
      Give your best proposal first and at most two alternatives after it. Confidence is 0 to 1.
      Rationale: one or two sentences an engineer can check.
    PROMPT

    TRANSFORM_SCHEMA = {
      type: "object", additionalProperties: false, required: %w[name args_json],
      properties: { name: { type: "string", enum: Transforms::NAMES }, args_json: { type: "string" } }
    }.freeze
    OUTPUT_SCHEMA = {
      type: "object", additionalProperties: false, required: %w[groups],
      properties: {
        groups: {
          type: "array",
          items: {
            type: "object", additionalProperties: false, required: %w[group_id proposals],
            properties: {
              group_id: { type: "string" },
              proposals: {
                type: "array",
                items: {
                  type: "object", additionalProperties: false, required: %w[outcome targets confidence rationale],
                  properties: {
                    outcome: { type: "string", enum: MappingRule::OUTCOMES },
                    targets: {
                      type: "array",
                      items: {
                        type: "object", additionalProperties: false, required: %w[concept_uri extension_name transforms],
                        properties: {
                          concept_uri: { type: "string" },
                          extension_name: { type: "string" },
                          transforms: { type: "array", items: TRANSFORM_SCHEMA }
                        }
                      }
                    },
                    confidence: { type: "number" },
                    rationale: { type: "string" }
                  }
                }
              }
            }
          }
        }
      }
    }.freeze

    def initialize(client: nil, model: ENV["CLAUDE_MODEL"].presence || DEFAULT_MODEL, log: AiLog.logger)
      @client = client || Anthropic::Client.new(api_key: ENV.fetch("ANTHROPIC_API_KEY"))
      @model = model
      @log = log
    end

    # entries: [[ProposalGroup, candidates]]. Returns { group_id => [raw proposal] }.
    def propose(entries)
      entries.each_slice(BATCH_SIZE).each_with_object({}) { |batch, answers| answers.merge!(ask(batch)) }
    end

    private
      def ask(batch)
        prompt = { groups: batch.map { |group, candidates| group_payload(group, candidates) } }.to_json
        @log.info({ event: "ai_request", model: @model, prompt: prompt }.to_json)
        message = @client.messages.create(
          model: @model, max_tokens: 8000, system_: SYSTEM_PROMPT,
          messages: [ { role: "user", content: prompt } ],
          output_config: { format: { type: :json_schema, schema: OUTPUT_SCHEMA } }
        )
        text = message.content.filter_map { |block| block.text if block.type == :text }.join
        @log.info({ event: "ai_response", model: @model, stop_reason: message.stop_reason, response: text }.to_json)
        return {} unless message.stop_reason == :end_turn

        JSON.parse(text).fetch("groups").to_h { |g| [ g["group_id"], g["proposals"].map { |p| normalise(p) } ] }
      rescue *RETRYABLE => e
        raise Unavailable, "Claude API: #{e.class}: #{e.message}"
      rescue JSON::ParserError, KeyError => e
        @log.warn({ event: "ai_response_rejected", reason: e.message }.to_json)
        {}
      end

      def group_payload(group, candidates)
        {
          group_id: group.id, source_pset: group.source_pset, source_prop: group.source_prop,
          source_unit: group.source_unit, ifc_classes: group.ifc_classes, sample_values: group.samples.first(3),
          candidates: candidates.map do |c|
            { uri: c.uri, label: c.label, kind: c.kind, value_type: c.value_type, unit_kind: c.unit_kind,
              allowed_values: c.allowed_values, definition: c.definition.to_s.truncate(300) }.compact
          end
        }
      end

      def normalise(proposal)
        targets = proposal["targets"].map do |t|
          {
            "concept_uri" => t["concept_uri"].presence, "extension_name" => t["extension_name"].presence,
            "transforms" => t["transforms"].map { |step| { "name" => step["name"], "args" => parse_args(step["args_json"]) } }
          }.compact
        end
        proposal.slice("outcome", "confidence", "rationale").merge("targets" => targets)
      end

      def parse_args(json)
        json.blank? ? {} : JSON.parse(json)
      rescue JSON::ParserError
        "unparseable args_json"
      end
  end
end
