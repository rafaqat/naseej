require "net/http"

module Worker
  # HTTP client for the IFC worker (docs/contracts.md §5).
  class HttpClient
    RETRYABLE_STATUSES = [ 502, 503, 504 ].freeze
    NETWORK_ERRORS = [ Errno::ECONNREFUSED, Errno::ECONNRESET, Errno::EHOSTUNREACH, Net::OpenTimeout,
                       Net::ReadTimeout, SocketError, EOFError ].freeze

    def self.from_env
      new(
        base_url: ENV.fetch("IFC_WORKER_URL", "http://localhost:8001"),
        token: ENV.fetch("IFC_WORKER_TOKEN", ""),
        timeout_s: Integer(ENV.fetch("WORKER_TIMEOUT_S", "120"))
      )
    end

    def initialize(base_url:, token:, timeout_s: 120)
      @base_uri = URI(base_url)
      @token = token
      @timeout_s = timeout_s
    end

    def parse(file, filename:)
      post_multipart("/parse", [ ifc_part(file, filename) ])
    end

    def preview(items)
      post_json("/preview", { items: items })
    end

    def repair(file, filename:, plan:)
      post_multipart("/repair", [ ifc_part(file, filename), [ "plan", plan.to_json ] ])
    end

    def validate(file, filename:, ids:, bcf: false)
      parts = [ ifc_part(file, filename), ids_part(ids) ]
      parts << [ "bcf", "true" ] if bcf
      post_multipart("/validate", parts)
    end

    def ids_check(xml)
      post_multipart("/ids/check", [ ids_part(xml) ])
    end

    def ids_build(draft)
      post_json("/ids/build", draft)
    end

    def embed(texts)
      post_json("/embed", { texts: texts })
    end

    def score(file, filename:, answer_key:)
      post_multipart("/score", [ ifc_part(file, filename), [ "answer_key", answer_key, { filename: "answer_key.json", content_type: "application/json" } ] ])
    end

    private
      def ifc_part(file, filename)
        [ "file", file, { filename: filename, content_type: "application/octet-stream" } ]
      end

      def ids_part(xml)
        [ "ids", xml, { filename: "rules.ids", content_type: "application/xml" } ]
      end

      def post_multipart(path, parts)
        request = Net::HTTP::Post.new(path)
        request.set_form(parts, "multipart/form-data")
        perform(request)
      end

      def post_json(path, body)
        request = Net::HTTP::Post.new(path, "Content-Type" => "application/json")
        request.body = body.to_json
        perform(request)
      end

      def perform(request)
        request["Authorization"] = "Bearer #{@token}"
        request["Accept"] = "application/json"
        response = http.request(request)
        body = parse_body(response)
        return body if response.is_a?(Net::HTTPSuccess)

        error = body.is_a?(Hash) ? body["error"] || {} : {}
        klass = RETRYABLE_STATUSES.include?(response.code.to_i) ? Unavailable : Error
        raise klass.new("worker #{request.path} returned #{response.code}: #{error["message"] || response.message}",
          code: error["code"] || "worker_http_#{response.code}", status: response.code.to_i)
      rescue *NETWORK_ERRORS => e
        raise Unavailable.new("worker #{request.path} unreachable: #{e.class}: #{e.message}", code: "worker_unavailable")
      end

      def parse_body(response)
        JSON.parse(response.body.presence || "{}")
      rescue JSON::ParserError
        raise Error.new("worker #{response.code} response is not JSON", code: "worker_bad_response", status: response.code.to_i)
      end

      def http
        Net::HTTP.new(@base_uri.host, @base_uri.port).tap do |h|
          h.use_ssl = @base_uri.scheme == "https"
          h.open_timeout = 5
          h.read_timeout = @timeout_s + 10
          h.write_timeout = @timeout_s
        end
      end
  end
end
