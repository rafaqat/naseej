module Api
  module V1
    class RuleSetsController < ApplicationController
      MAX_DRAFT_TEXT = 4000

      before_action :require_rule_manager, except: :index
      rescue_from(Drafters::Unavailable) { |e| render_error(:service_unavailable, "AI_UNAVAILABLE", e.message) }
      rescue_from(Drafters::Failed) { |e| render_error(:unprocessable_entity, "draft_failed", e.message) }

      def index
        programme = Programme.find(params[:programme_id])
        rule_sets = RuleSet.where(programme: programme).or(RuleSet.baseline)
          .in_order_of(:kind, RuleSet::KINDS).order(created_at: :desc)
        render json: { rule_sets: rule_sets.map { |r| ApiJson.rule_set(r) } }
      end

      # Accepts an IDS file (multipart) or the xml of an approved draft (JSON). The worker validates it
      # against IDS 1.0 ids.xsd before anything is saved.
      def create
        programme = Programme.find(params[:programme_id])
        xml, name, filename = submitted_ids
        check = Integrations.worker.ids_check(xml)
        unless check["valid"]
          return render_error(:unprocessable_entity, "invalid_ids", "The file is not a valid IDS 1.0 document.", details: Array(check["errors"]))
        end

        rule_set = programme.rule_sets.new(name: name, kind: "programme")
        rule_set.attach_ids(xml, filename: filename, specifications: RuleSet.summaries(check))
        rule_set.save!
        rule_set.activate!
        render json: ApiJson.rule_set(rule_set), status: :created
      end

      # Plain language to IDS (SPEC §11 stretch goal). Nothing is saved: the owner posts the xml to create.
      def draft
        programme = Programme.find(params[:programme_id])
        text = params.require(:text).to_s.strip
        if text.length > MAX_DRAFT_TEXT
          return render_error(:unprocessable_entity, "text_too_long", "Write the rule in at most #{MAX_DRAFT_TEXT} characters.")
        end

        drafter = Integrations.drafter
        built = Integrations.worker.ids_build(drafter.draft(text, programme: programme))
        check = Integrations.worker.ids_check(built.fetch("xml"))
        render json: { text: text, xml: built["xml"], valid: check["valid"], errors: Array(check["errors"]),
                       specifications: RuleSet.summaries(check), proposed_by: drafter.proposed_by }
      end

      private
        def require_rule_manager
          authorize!(current_user.can_manage_rule_sets?, "Only owners and admins manage programme rules.")
        end

        def submitted_ids
          if params[:xml].present?
            name = params[:name].presence || "Drafted rules"
            return [ params[:xml].to_s, name, "#{name.parameterize.presence || "rules"}.ids" ]
          end

          file = params.require(:file)
          raise ActionController::ParameterMissing, :file unless file.respond_to?(:read)
          [ file.read.to_s, params[:name].presence || File.basename(file.original_filename.to_s, ".*"),
            file.original_filename.presence || "rules.ids" ]
        end
    end
  end
end
