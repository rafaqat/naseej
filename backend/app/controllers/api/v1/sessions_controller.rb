module Api
  module V1
    class SessionsController < ApplicationController
      allow_unauthenticated_access only: :create
      rate_limit to: 10, within: 3.minutes, only: :create,
        with: -> { render_error(:too_many_requests, "rate_limited", "Too many sign-in attempts. Try again later.") }

      def show
        render json: { user: ApiJson.user(current_user) }
      end

      def create
        email, password = params.values_at(:email, :password).map(&:to_s)
        user = User.authenticate_by(email_address: email, password: password) if email.present? && password.present?
        return render_error(:unauthorized, "invalid_credentials", "Wrong email or password.") unless user

        start_new_session_for(user)
        render json: { user: ApiJson.user(user) }
      end

      def destroy
        terminate_session
        head :no_content
      end
    end
  end
end
