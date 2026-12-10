module Api
  module V1
    module Admin
      class CompaniesController < BaseController
        def index
          render json: { companies: Company.order(:name).map { |c| ApiJson.company(c) } }
        end

        def create
          render json: ApiJson.company(Company.create!(company_params)), status: :created
        end

        def update
          company = Company.find(params[:id])
          company.update!(company_params)
          render json: ApiJson.company(company)
        end

        private
          def company_params
            params.permit(:name, :kind)
          end
      end
    end
  end
end
