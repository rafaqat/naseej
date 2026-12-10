require "test_helper"

class UploadsTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  def ifc(name = "contractor_a.ifc", body: DemoModel.ifc_text(name))
    Rack::Test::UploadedFile.new(StringIO.new(body), "application/octet-stream", original_filename: name)
  end

  test "a contractor uploads for their own company and the parse job is queued" do
    sign_in_as users(:contractor_a)
    assert_enqueued_jobs(1, only: ParseJob) do
      post api_v1_programme_uploads_path(programmes(:demo)), params: { file: ifc, answer_key: Rack::Test::UploadedFile.new(StringIO.new("{}"), "application/json", original_filename: "k.json") }
    end

    assert_response :created
    assert_schema("Upload", json)
    assert_nil json["schema_check"]
    assert_equal [ "queued", "contractor_a.ifc", companies(:al_bina).id, "Contractor A", false, true ],
      json.values_at("status", "file_name").push(json.dig("company", "id"), json["uploaded_by"], json["has_repaired_file"], json["has_answer_key"])
  end

  test "upload checks: extension, IFC header, size and answer key" do
    sign_in_as users(:contractor_a)
    path = api_v1_programme_uploads_path(programmes(:demo))

    post path, params: { file: ifc("model.txt") }
    assert_equal [ 422, "invalid_extension" ], [ response.status, json.dig("error", "code") ]

    post path, params: { file: ifc("model.ifc", body: "PK\x03\x04 not an ifc") }
    assert_equal [ 422, "invalid_ifc_header" ], [ response.status, json.dig("error", "code") ]

    post path, params: { file: ifc, answer_key: Rack::Test::UploadedFile.new(StringIO.new("{oops"), "application/json", original_filename: "k.json") }
    assert_equal [ 422, "invalid_answer_key" ], [ response.status, json.dig("error", "code") ]

    Rails.configuration.x.max_upload_mb = 0
    post path, params: { file: ifc }
    assert_equal [ 413, "file_too_large" ], [ response.status, json.dig("error", "code") ]
  ensure
    Rails.configuration.x.max_upload_mb = 200
  end

  test "engineers and owners cannot upload; admins upload for any company" do
    sign_in_as users(:engineer)
    post api_v1_programme_uploads_path(programmes(:demo)), params: { file: ifc }
    assert_response :forbidden

    sign_in_as users(:admin)
    post api_v1_programme_uploads_path(programmes(:demo)), params: { file: ifc, company_id: companies(:gulf_mep).id }
    assert_response :created
    assert_equal companies(:gulf_mep).id, json.dig("company", "id")
  end

  test "contractors see only their own company's uploads and files" do
    mine = create_upload(user: users(:contractor_a))
    theirs = create_upload(user: users(:contractor_b), file_name: "contractor_b.ifc")
    sign_in_as users(:contractor_a)

    get api_v1_programme_uploads_path(programmes(:demo))
    assert_equal [ mine.id ], json["uploads"].map { |u| u["id"] }
    get api_v1_upload_path(theirs)
    assert_response :not_found
    get api_v1_upload_file_path(theirs)
    assert_response :not_found
    get api_v1_upload_elements_path(theirs)
    assert_response :not_found

    get api_v1_upload_file_path(mine)
    assert_response :ok
    assert_equal DemoModel.ifc_text("contractor_a.ifc"), response.body
    get api_v1_upload_file_path(mine, variant: "repaired")
    assert_response :not_found

    sign_in_as users(:owner)
    get api_v1_programme_uploads_path(programmes(:demo))
    assert_equal [ mine.id, theirs.id ].sort, json["uploads"].map { |u| u["id"] }.sort
  end

  test "the upload list runs the same number of queries for one upload or four" do
    sign_in_as users(:owner)
    create_upload
    one = count_queries { get api_v1_programme_uploads_path(programmes(:demo)) }
    3.times { |i| create_upload(user: i.even? ? users(:contractor_b) : users(:contractor_a), file_name: "contractor_b.ifc") }
    four = count_queries { get api_v1_programme_uploads_path(programmes(:demo)) }

    assert_equal 4, json["uploads"].size
    assert_equal one, four
  end

  test "Active Storage has no public routes" do
    assert_not Rails.application.routes.routes.any? { |r| r.path.spec.to_s.include?("active_storage") }
  end

  private
    def count_queries(&block)
      count = 0
      counter = ->(*, payload) { count += 1 unless payload[:name].in?([ "SCHEMA", "TRANSACTION" ]) || payload[:cached] }
      ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &block)
      count
    end
end
