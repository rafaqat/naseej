module Api
  module V1
    class CheckResultsController < ApplicationController
      def index
        upload = Upload.visible_to(current_user).find(params[:upload_id])
        results = upload.check_results.includes(:rule_set).order(:phase)
        render json: { check_results: results.map { |r| ApiJson.check_result(r) } }
      end
    end
  end
end
