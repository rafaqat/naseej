module Api
  module V1
    # Streams the original or repaired IFC. Files are never exposed through public Active Storage URLs.
    class UploadFilesController < ApplicationController
      include ActiveStorage::Streaming

      def show
        upload = Upload.visible_to(current_user).find(params[:upload_id])
        attachment = params[:variant] == "repaired" ? upload.repaired_file : upload.original_file
        return render_error(:not_found, "not_found", "No #{params[:variant] || "original"} file yet.") unless attachment.attached?

        send_blob_stream(attachment.blob, disposition: "attachment")
      end
    end
  end
end
