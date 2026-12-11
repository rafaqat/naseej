module Api
  module V1
    class ElementsController < ApplicationController
      PER_PAGE = 100

      def index
        upload = Upload.visible_to(current_user).find(params[:upload_id])
        scope = upload.elements
        scope = scope.changed_by_repair if params[:filter] == "changed"
        scope = scope.where(fails_programme_rules: true) if params[:filter] == "issues"
        page = [ params.fetch(:page, 1).to_i, 1 ].max
        elements = scope.order(:ifc_class, :name, :global_id).offset((page - 1) * PER_PAGE).limit(PER_PAGE).to_a
        changed = upload.elements.changed_by_repair.where(id: elements.map(&:id)).pluck(:id).to_set
        render json: {
          elements: elements.map { |e| ApiJson.element_summary(e, changed: changed.include?(e.id)) },
          page: page, per_page: PER_PAGE, total: scope.count
        }
      end

      def show
        element = Element.where(upload: Upload.visible_to(current_user)).find(params[:id])
        upload = element.upload
        applications = element.mapping_applications.includes(:mapping_rule).order(:applied_at).to_a
        before = element.property_values.order(:pset_name, :prop_name).map { |v| ApiJson.property_value(v) }
        repaired = applications.flat_map { |a| a.after.reject { |t| t["kind"] == "class" }.map { |t| ApiJson.repaired_property(t, upload.programme) } }
        render json: {
          element: ApiJson.element_summary(element, changed: applications.any? || element.repaired_ifc_class.present?),
          properties_before: before,
          properties_after: before + repaired,
          applications: applications.map { |a| ApiJson.mapping_application(a) },
          ids_results: ids_results(upload, element)
        }
      end

      private
        # The worker reports failures only, so a pass is shown where a specification failed before
        # repair and no longer fails after it. Results are grouped by rule set kind, programme first.
        def ids_results(upload, element)
          upload.check_results.programme_first.includes(:rule_set).group_by { |c| c.rule_set.kind }.flat_map do |kind, checks|
            by_phase = checks.index_by(&:phase)
            failed = CheckResult::PHASES.index_with do |phase|
              Array(by_phase[phase]&.failures).select { |f| f["global_id"] == element.global_id }
            end
            rows = failed.flat_map do |phase, failures|
              failures.map { |f| { kind: kind, phase: phase, specification: f["specification"], passed: false, reason: f["reason"] } }
            end
            next rows unless by_phase.key?("after_repair")

            fixed = failed["before_repair"].map { |f| f["specification"] } - failed["after_repair"].map { |f| f["specification"] }
            rows + fixed.uniq.map { |spec| { kind: kind, phase: "after_repair", specification: spec, passed: true, reason: nil } }
          end
        end
    end
  end
end
