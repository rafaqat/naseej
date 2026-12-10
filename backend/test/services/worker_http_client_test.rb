require "test_helper"

class WorkerHttpClientTest < ActiveSupport::TestCase
  setup { @client = Worker::HttpClient.new(base_url: "http://worker.test:8001", token: "t0ken", timeout_s: 5) }

  test "parse posts the file as multipart with the bearer token" do
    stub = stub_request(:post, "http://worker.test:8001/parse")
      .with(headers: { "Authorization" => "Bearer t0ken" }) { |req| req.headers["Content-Type"].start_with?("multipart/form-data") && req.body.include?('filename="a.ifc"') && req.body.include?("ISO-10303-21") }
      .to_return(status: 200, body: { header: { schema: "IFC4" }, elements: [] }.to_json)

    result = @client.parse(StringIO.new("ISO-10303-21;"), filename: "a.ifc")

    assert_equal({ "header" => { "schema" => "IFC4" }, "elements" => [] }, result)
    assert_requested stub
  end

  test "preview posts JSON" do
    stub_request(:post, "http://worker.test:8001/preview").with(body: { items: [ { id: "x", values: [ 1 ], transforms: [] } ] }.to_json)
      .to_return(status: 200, body: { items: [] }.to_json)
    assert_equal({ "items" => [] }, @client.preview([ { id: "x", values: [ 1 ], transforms: [] } ]))
  end

  test "a 4xx keeps the worker's error code; a 503 or a refused connection is retryable" do
    stub_request(:post, "http://worker.test:8001/parse").to_return(status: 422, body: { error: { code: "UNSUPPORTED_SCHEMA", message: "IFC2X2" } }.to_json)
    error = assert_raises(Worker::Error) { @client.parse(StringIO.new("x"), filename: "a.ifc") }
    assert_equal [ "UNSUPPORTED_SCHEMA", 422, false ], [ error.code, error.status, error.is_a?(Worker::Unavailable) ]

    stub_request(:post, "http://worker.test:8001/validate").to_return(status: 503, body: "{}")
    assert_raises(Worker::Unavailable) { @client.validate(StringIO.new("x"), filename: "a.ifc", ids: "<ids/>") }

    stub_request(:post, "http://worker.test:8001/repair").to_raise(Errno::ECONNREFUSED)
    assert_raises(Worker::Unavailable) { @client.repair(StringIO.new("x"), filename: "a.ifc", plan: {}) }
  end

  test "validate asks for BCF only when told to; ids_check sends the IDS as multipart" do
    with_bcf = stub_request(:post, "http://worker.test:8001/validate")
      .with { |req| req.body.include?('name="bcf"') && req.body.include?("true") }
      .to_return(status: 200, body: { bcf_b64: "UEs=" }.to_json)
    assert_equal({ "bcf_b64" => "UEs=" }, @client.validate(StringIO.new("x"), filename: "a.ifc", ids: "<ids/>", bcf: true))
    assert_requested with_bcf

    stub = stub_request(:post, "http://worker.test:8001/ids/check")
      .with { |req| req.headers["Content-Type"].start_with?("multipart/form-data") && req.body.include?('name="ids"; filename="rules.ids"') && req.body.include?("<ids:ids/>") }
      .to_return(status: 200, body: { valid: false, errors: [ "bad" ], specifications: [] }.to_json)
    assert_equal({ "valid" => false, "errors" => [ "bad" ], "specifications" => [] }, @client.ids_check("<ids:ids/>"))
    assert_requested stub
  end

  test "ids_build and embed post JSON" do
    stub_request(:post, "http://worker.test:8001/ids/build").with(body: { title: "t", specifications: [] }.to_json)
      .to_return(status: 200, body: { xml: "<ids/>", valid: true, errors: [] }.to_json)
    assert_equal "<ids/>", @client.ids_build({ title: "t", specifications: [] })["xml"]

    stub_request(:post, "http://worker.test:8001/embed").with(body: { texts: [ "door" ] }.to_json)
      .to_return(status: 200, body: { model: "m", dim: 2, vectors: [ [ 0.6, 0.8 ] ] }.to_json)
    assert_equal [ [ 0.6, 0.8 ] ], @client.embed([ "door" ])["vectors"]
  end
end
