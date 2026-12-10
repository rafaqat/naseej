module Api
  module V1
    module Admin
      class ProgrammesController < BaseController
        def index
          render json: { programmes: Programme.order(:name).map { |p| ApiJson.programme(p) } }
        end

        def create
          render json: ApiJson.programme(Programme.create!(programme_params)), status: :created
        end

        def update
          programme = Programme.find(params[:id])
          programme.update!(programme_params)
          render json: ApiJson.programme(programme)
        end

        private
          def programme_params
            params.permit(:name, :description, :code)
          end
      end
    end
  end
end
