module Worker
  class Error < StandardError
    attr_reader :code, :status

    def initialize(message, code: "worker_error", status: nil)
      super(message)
      @code = code
      @status = status
    end
  end
end
