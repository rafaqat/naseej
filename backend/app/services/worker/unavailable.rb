module Worker
  # Connection failures, timeouts and gateway errors: the pipeline retries these.
  class Unavailable < Error; end
end
