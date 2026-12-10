module Api
  module V1
    class MappingRulesController < ApplicationController
      before_action :require_reviewer, except: %i[index promote]

      def index
        rules = MappingRule.order(updated_at: :desc)
        rules = rules.where(status: params[:status]) if params[:status].present?
        rules = rules.where(status: "approved") unless current_user.can_see_review_queue?
        rules = rules.where(programme_id: [ nil, params[:programme_id] ]) if params[:programme_id].present?
        rules = search(rules, params[:q]) if params[:q].present?
        render json: { rules: ApiJson.mapping_rules(rules.limit(500).to_a) }
      end

      def update
        rule = MappingRule.find(params[:id])
        raise MappingRule::NotReviewable, "only a proposed rule can be corrected" unless rule.proposed?
        definition = RuleDefinition.check!(
          { "outcome" => params.require(:outcome), "targets" => target_params, "confidence" => rule.confidence,
            "rationale" => rule.rationale },
          programme: rule.programme, source_unit: rule.source_unit
        )
        rule.update!(definition.rule_attributes.merge(proposed_by: "user"))
        render json: refresh_samples(rule, definition)
      rescue RuleDefinition::Invalid => e
        render_error(:unprocessable_entity, "invalid_rule", e.message)
      end

      def approve
        render json: ApiJson.mapping_rule(MappingRule.find(params[:id]).approve!(by: current_user))
      end

      def reject
        render json: ApiJson.mapping_rule(MappingRule.find(params[:id]).reject!)
      end

      def promote
        authorize!(current_user.admin?, "Only admins make rules reusable across programmes.")
        render json: ApiJson.mapping_rule(MappingRule.find(params[:id]).promote!)
      end

      # Approves rank-1 proposals at or above the threshold. Safety-critical rules always need a named,
      # individual approval (SPEC §8 step 4).
      def bulk_approve
        programme = Programme.find(params.require(:programme_id))
        threshold = [ params.fetch(:min_confidence, 0.9).to_f, 0.9 ].max
        rank_one = MappingProposal.where(rank: 1).select(:mapping_rule_id)
        candidates = programme.mapping_rules.where(status: "proposed", id: rank_one)
          .where.not(outcome: "no_match").where(confidence: threshold..)
        skipped = candidates.where(safety_critical: true).count
        approved = candidates.where(safety_critical: false).order(confidence: :desc).to_a
          .count { |rule| rule.reload.proposed? && rule.approve!(by: current_user) }
        render json: { approved: approved, skipped_safety_critical: skipped }
      end

      private
        def require_reviewer
          authorize!(current_user.can_review?, "Only engineers review mapping rules.")
        end

        # Shape is checked by RuleDefinition.check!, so the raw targets pass through unchanged.
        def target_params
          Array(params.require(:targets)).map do |t|
            t.to_unsafe_h.slice("concept_id", "concept_uri", "extension_name", "transforms")
          end
        end

        def refresh_samples(rule, definition)
          proposals = rule.mapping_proposals.order(:rank).to_a
          proposals.each do |proposal|
            values = proposal.samples.map { |s| s["before"] }
            proposal.update!(samples: SamplePreview.call([ [ rule.id, definition.targets ] ], values).fetch(rule.id))
          end
          { rank: proposals.first&.rank || 1, rule: ApiJson.mapping_rule(rule), samples: proposals.first&.samples || [] }
        end

        def search(rules, query)
          like = "%#{MappingRule.sanitize_sql_like(query)}%"
          concept_ids = Concept.where("uri ILIKE :q OR label ILIKE :q", q: like).select("id::text")
          rules.where("source_pset ILIKE :q OR source_prop ILIKE :q", q: like)
            .or(rules.where("EXISTS (SELECT 1 FROM jsonb_array_elements(mapping_rules.targets) t WHERE t->>'concept_id' IN (#{concept_ids.to_sql}))"))
        end
    end
  end
end
