module Api
  module V1
    class CheckResultsController < ApplicationController
      include ActiveStorage::Streaming

      def index
        upload = Upload.visible_to(current_user).find(params[:upload_id])
        results = upload.check_results.includes(:rule_set, :bcf_attachment).order(:phase).programme_first
        render json: { check_results: results.map { |r| ApiJson.check_result(r) } }
      end

      def bcf
        result = CheckResult.where(upload: Upload.visible_to(current_user)).find(params[:id])
        return render_error(:not_found, "not_found", "This check produced no BCF.") unless result.bcf.attached?

        send_blob_stream(result.bcf.blob, disposition: "attachment")
      end
    end
  end
end
