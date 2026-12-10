module Api
  module V1
    class ProgrammesController < ApplicationController
      def index
        render json: { programmes: Programme.order(:name).map { |p| ApiJson.programme(p) } }
      end

      def show
        render json: ApiJson.programme(Programme.find(params[:id]))
      end
    end
  end
end
