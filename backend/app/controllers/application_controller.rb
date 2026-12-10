class ApplicationController < ActionController::API
  include ActionController::Cookies
  include Authentication

  class Forbidden < StandardError; end

  rescue_from(ActiveRecord::RecordNotFound) { render_error(:not_found, "not_found", "Not found.") }
  rescue_from(Forbidden) { |e| render_error(:forbidden, "forbidden", e.message) }
  rescue_from(ActionController::ParameterMissing) { |e| render_error(:unprocessable_entity, "missing_parameter", e.message) }
  rescue_from(MappingRule::NotReviewable) { |e| render_error(:unprocessable_entity, "not_reviewable", e.message) }
  rescue_from(ActiveRecord::RecordInvalid) do |e|
    render_error(:unprocessable_entity, "invalid_record", e.record.errors.full_messages.to_sentence, details: e.record.errors.full_messages)
  end
  rescue_from(Worker::Error) do |e|
    if e.status == 422 then render_error(:unprocessable_entity, e.code, e.message)
    else render_error(:bad_gateway, "worker_error", e.message)
    end
  end
  rescue_from(Worker::Unavailable) { |e| render_error(:service_unavailable, "worker_unavailable", e.message) }

  private
    def current_user
      Current.user
    end

    def authorize!(allowed, message = "You are not allowed to do this.")
      raise Forbidden, message unless allowed
    end

    def render_error(status, code, message, details: nil)
      render json: { error: { code: code, message: message, details: details }.compact }, status: status
    end
end
