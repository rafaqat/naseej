class ApplicationController < ActionController::API
  include ActionController::Cookies
  include Authentication

  class Forbidden < StandardError; end

  rescue_from(ActiveRecord::RecordNotFound) { render_error(:not_found, "not_found", "Not found.") }
  rescue_from(Forbidden) { |e| render_error(:forbidden, "forbidden", e.message) }
  rescue_from(ActionController::ParameterMissing) { |e| render_error(:unprocessable_entity, "missing_parameter", e.message) }
  rescue_from(MappingRule::NotReviewable) { |e| render_error(:unprocessable_entity, "not_reviewable", e.message) }

  private
    def current_user
      Current.user
    end

    def authorize!(allowed, message = "You are not allowed to do this.")
      raise Forbidden, message unless allowed
    end

    def render_error(status, code, message)
      render json: { error: { code: code, message: message } }, status: status
    end
end
