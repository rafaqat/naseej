module Api
  module V1
    class RuleSetsController < ApplicationController
      def index
        programme = Programme.find(params[:programme_id])
        render json: { rule_sets: programme.rule_sets.order(created_at: :desc).map { |r| ApiJson.rule_set(r) } }
      end

      def create
        authorize!(current_user.can_manage_rule_sets?, "Only owners and admins manage programme rules.")
        programme = Programme.find(params[:programme_id])
        file = params.require(:file)
        xml = file.read.to_s
        count = RuleSet.count_specifications(xml)
        unless xml.include?("<") && xml.match?(/<(\w+:)?ids[\s>]/) && count.positive?
          return render_error(:unprocessable_entity, "invalid_ids", "The file is not an IDS document with specifications.")
        end

        rule_set = programme.rule_sets.new(name: params[:name].presence || File.basename(file.original_filename.to_s, ".*"),
          specification_count: count)
        rule_set.ids_file.attach(io: StringIO.new(xml), filename: file.original_filename.presence || "rules.ids",
          content_type: "application/xml", identify: false)
        rule_set.save!
        rule_set.activate!
        render json: ApiJson.rule_set(rule_set), status: :created
      end
    end
  end
end
