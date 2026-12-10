# Stores AI proposals for an upload's unmatched groups as proposed MappingRules plus MappingProposals.
# A group whose source key already has proposed rules in the programme links to them instead of asking
# the AI again, so a second upload with the same fields never duplicates a pending rule.
class ProposalWriter
  CONFIDENCE_FLOOR = 0.5

  def initialize(upload)
    @upload = upload
    @programme = upload.programme
  end

  def call(groups)
    fresh = groups.reject { |group| link_existing(group) }
    fresh.each_slice(Proposers::Claude::BATCH_SIZE) do |batch|
      answers = Integrations.proposer.propose(batch.map { |g| [ g, CandidateFinder.call(g, @programme) ] })
      batch.each { |group| create_rules(group, answers.fetch(group.id, [])) }
    end
  end

  private
    def link_existing(group)
      rules = MappingRule.where(status: "proposed", programme_id: @programme.id).with_source_key(group.source_key)
        .order(confidence: :desc).to_a
      return false if rules.empty?

      ranks = MappingProposal.where(mapping_rule_id: rules.map(&:id)).group(:mapping_rule_id).minimum(:rank)
      samples = SamplePreview.call(rules.map { |r| [ r.id, r.resolved_targets ] }, group.samples)
      rules.each_with_index do |rule, i|
        link(rule, rank: ranks.fetch(rule.id, i + 1), samples: samples.fetch(rule.id))
      end
      true
    end

    def create_rules(group, raw_proposals)
      definitions = checked(group, raw_proposals)
      samples = SamplePreview.call(definitions.each_with_index.map { |d, i| [ i, d.targets ] }, group.samples)
      MappingRule.transaction do
        definitions.each_with_index do |definition, i|
          rule = MappingRule.create!(group.source_key.merge(definition.rule_attributes)
            .merge(programme: @programme, status: "proposed", proposed_by: "ai"))
          link(rule, rank: i + 1, samples: samples.fetch(i))
        end
      end
    end

    def checked(group, raw_proposals)
      definitions = raw_proposals.filter_map do |raw|
        RuleDefinition.check!(raw, programme: @programme, source_unit: group.source_unit)
      rescue RuleDefinition::Invalid => e
        AiLog.logger.warn({ event: "proposal_rejected", group: group.source_key, reason: e.message }.to_json)
        nil
      end
      return [ RuleDefinition.no_match("The AI gave no usable proposal.") ] if definitions.empty?

      best = definitions.first
      if best.confidence < CONFIDENCE_FLOOR && best.outcome != "no_match"
        definitions[0] = RuleDefinition.no_match("Below #{CONFIDENCE_FLOOR} confidence: #{best.rationale}", confidence: best.confidence)
      end
      definitions
    end

    def link(rule, rank:, samples:)
      MappingProposal.upsert({ upload_id: @upload.id, mapping_rule_id: rule.id, rank: rank, samples: samples },
        unique_by: %i[upload_id mapping_rule_id])
    end
end
