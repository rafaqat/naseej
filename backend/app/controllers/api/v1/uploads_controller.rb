module Api
  module V1
    class UploadsController < ApplicationController
      IFC_HEADER = "ISO-10303-21".freeze

      def index
        programme = Programme.find(params[:programme_id])
        uploads = Upload.visible_to(current_user).where(programme: programme).order(created_at: :desc)
          .includes(:company, :repaired_file_attachment, :answer_key_attachment).to_a
        pending = Upload.pending_review_counts(uploads.map(&:id))
        render json: { uploads: uploads.map { |u| ApiJson.upload(u, pending_review_count: pending.fetch(u.id, 0)) } }
      end

      def show
        render json: ApiJson.upload(Upload.visible_to(current_user).find(params[:id]))
      end

      def create
        programme = Programme.find(params[:programme_id])
        company = current_user.admin? && params[:company_id].present? ? Company.find(params[:company_id]) : current_user.company
        authorize!(current_user.can_upload_for?(company), "Only contractors (for their own company) and admins upload models.")
        file = params.require(:file)
        return unless acceptable_ifc?(file) && acceptable_answer_key?(params[:answer_key])

        upload = Upload.new(programme: programme, company: company, uploaded_by: current_user, file_name: file.original_filename)
        upload.original_file.attach(io: file.tempfile, filename: file.original_filename,
          content_type: "application/octet-stream", identify: false)
        if (key = params[:answer_key]).present?
          upload.answer_key.attach(io: key.tempfile, filename: "answer_key.json", content_type: "application/json", identify: false)
        end
        upload.save!
        ParseJob.perform_later(upload)
        render json: ApiJson.upload(upload), status: :created
      end

      private
        def acceptable_ifc?(file)
          unless file.respond_to?(:original_filename) && File.extname(file.original_filename.to_s).casecmp?(".ifc")
            render_error(:unprocessable_entity, "invalid_extension", "Upload an .ifc file.")
            return false
          end
          if file.size > Rails.configuration.x.max_upload_mb.megabytes
            render_error(413, "file_too_large", "The file is larger than #{Rails.configuration.x.max_upload_mb} MB.")
            return false
          end
          header = file.tempfile.read(64).to_s.b.sub(/\A(\xEF\xBB\xBF)?\s*/n, "")
          file.tempfile.rewind
          return true if header.start_with?(IFC_HEADER)
          render_error(:unprocessable_entity, "invalid_ifc_header", "The file does not start with #{IFC_HEADER}.")
          false
        end

        def acceptable_answer_key?(key)
          return true if key.blank?
          JSON.parse(key.read).tap { key.rewind }
          true
        rescue JSON::ParserError, NoMethodError
          render_error(:unprocessable_entity, "invalid_answer_key", "answer_key must be a JSON file.")
          false
        end
    end
  end
end
