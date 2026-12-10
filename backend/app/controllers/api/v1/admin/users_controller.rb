module Api
  module V1
    module Admin
      class UsersController < BaseController
        def index
          render json: { users: User.includes(:company).order(:name).map { |u| ApiJson.user(u) } }
        end

        def create
          attributes = user_params
          missing = %w[email_address name role company_id password].reject { |key| attributes[key].present? }
          if missing.any?
            return render_error(:unprocessable_entity, "missing_parameter", "Give #{missing.map { |k| k.delete_suffix("_address") }.to_sentence}.")
          end
          render json: ApiJson.user(User.create!(attributes)), status: :created
        end

        def update
          user = User.find(params[:id])
          attributes = user_params
          if user == current_user && attributes.key?("role") && attributes["role"] != "admin"
            return render_error(:unprocessable_entity, "own_admin_role", "You cannot remove your own admin role.")
          end
          user.update!(attributes)
          render json: ApiJson.user(user)
        end

        def destroy
          user = User.find(params[:id])
          return render_error(:unprocessable_entity, "own_account", "You cannot delete your own account.") if user == current_user

          user.destroy!
          head :no_content
        end

        private
          def user_params
            attributes = params.permit(:email, :name, :role, :company_id, :password).to_h
            attributes["email_address"] = attributes.delete("email") if attributes.key?("email")
            attributes
          end
      end
    end
  end
end
