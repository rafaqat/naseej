# Base for the upload pipeline (SPEC §8). Each step sets Upload.status, rebuilds its own output from
# scratch so a retry converges, and enqueues the next step. Worker and AI outages are retried; any other
# error, or an exhausted retry, marks the upload failed with the reason.
class PipelineJob < ApplicationJob
  queue_as :pipeline

  rescue_from(StandardError) { |error| fail_upload(error) }
  retry_on Worker::Unavailable, Proposers::Unavailable, wait: :polynomially_longer, attempts: 3 do |job, error|
    job.send(:fail_upload, error)
  end
  discard_on ActiveJob::DeserializationError

  private
    def upload
      arguments.first
    end

    def fail_upload(error)
      Rails.logger.error("#{self.class.name} failed for upload #{upload.id}: #{error.class}: #{error.message}")
      upload.fail!("#{self.class.name.delete_suffix("Job").downcase}: #{error.message}")
    end
end
