require "test_helper"

class AdminTest < ActionDispatch::IntegrationTest
  setup { sign_in_as users(:admin) }

  test "admins list, create and update programmes; the code is fixed once the programme is in use" do
    post api_v1_admin_programmes_path, params: { name: "Coastal Towers", code: "CoastalTowers", description: "Phase 1" }, as: :json
    assert_response :created
    assert_schema("Programme", json)
    created = json["id"]

    patch api_v1_admin_programme_path(created), params: { code: "Coastal2" }, as: :json
    assert_equal "Coastal2", json["code"]
    post api_v1_admin_programmes_path, params: { name: "Bad", code: "CPset_X" }, as: :json
    assert_equal [ 422, "invalid_record" ], [ response.status, json.dig("error", "code") ]
    assert_includes json.dig("error", "details"), "Code is invalid"

    create_upload(programme: programmes(:demo))
    patch api_v1_admin_programme_path(programmes(:demo)), params: { code: "Renamed" }, as: :json
    assert_equal [ 422, [ "Code cannot change once the programme has uploads or extension concepts" ] ], [ response.status, json.dig("error", "details") ]
    patch api_v1_admin_programme_path(programmes(:demo)), params: { name: "Demo Programme 2" }, as: :json
    assert_response :ok

    get api_v1_admin_programmes_path
    json["programmes"].each { |p| assert_schema("Programme", p) }
    assert_equal [ "Coastal Towers", "Demo Programme 2", "Other Programme" ], json["programmes"].map { |p| p["name"] }
  end

  test "admins list, create and update companies" do
    post api_v1_admin_companies_path, params: { name: "Red Sea Builders", kind: "contractor" }, as: :json
    assert_response :created
    assert_schema("Company", json)
    patch api_v1_admin_company_path(json["id"]), params: { kind: "pmc" }, as: :json
    assert_equal [ "Red Sea Builders", "pmc" ], json.values_at("name", "kind")
    post api_v1_admin_companies_path, params: { name: "Al Bina Contracting", kind: "contractor" }, as: :json
    assert_equal [ 422, "invalid_record" ], [ response.status, json.dig("error", "code") ]

    get api_v1_admin_companies_path
    assert_equal 5, json["companies"].size
  end

  test "admins create users who can sign in, and update any subset of fields" do
    post api_v1_admin_users_path, params: { email: "New.Engineer@Naseej.test", name: "New Engineer", role: "engineer",
                                            company_id: companies(:pmc).id, password: "long-enough-1" }, as: :json
    assert_response :created
    assert_schema("User", json)
    assert_equal [ "new.engineer@naseej.test", "engineer", companies(:pmc).id ], json.values_at("email", "role").push(json.dig("company", "id"))
    created = json["id"]

    post api_v1_admin_users_path, params: { email: "x@naseej.test", name: "X", role: "engineer", company_id: companies(:pmc).id }, as: :json
    assert_equal [ 422, "missing_parameter", "Give password." ], [ response.status, json.dig("error", "code"), json.dig("error", "message") ]
    post api_v1_admin_users_path, params: { email: "x@naseej.test", name: "X", role: "engineer", company_id: companies(:pmc).id, password: "short" }, as: :json
    assert_equal [ 422, "invalid_record" ], [ response.status, json.dig("error", "code") ]

    patch api_v1_admin_user_path(created), params: { role: "owner", company_id: companies(:owner).id }, as: :json
    assert_equal [ "owner", "Programme Owner" ], [ json["role"], json.dig("company", "name") ]
    patch api_v1_admin_user_path(created), params: { password: "another-pass-2" }, as: :json
    assert_response :ok
    sign_in_as User.find(created), password: "another-pass-2"

    sign_in_as users(:admin)
    get api_v1_admin_users_path
    json["users"].each { |u| assert_schema("User", u) }
    assert_equal 6, json["users"].size
  end

  test "an admin cannot remove their own admin role or delete themselves" do
    patch api_v1_admin_user_path(users(:admin)), params: { role: "owner" }, as: :json
    assert_equal [ 422, "own_admin_role" ], [ response.status, json.dig("error", "code") ]
    delete api_v1_admin_user_path(users(:admin))
    assert_equal [ 422, "own_account" ], [ response.status, json.dig("error", "code") ]
    assert users(:admin).reload.admin?
  end

  test "deleting a user removes their sessions; their uploads and approvals keep their name" do
    upload = create_upload(user: users(:contractor_a))
    rule = MappingRule.create!(programme: programmes(:demo), source_pset: "Other", source_prop: "Workset", outcome: "keep", status: "proposed")
    rule.approve!(by: users(:engineer))
    users(:engineer).sessions.create!

    delete api_v1_admin_user_path(users(:engineer))
    assert_response :no_content
    delete api_v1_admin_user_path(users(:contractor_a))
    assert_response :no_content

    assert_equal 0, Session.where(user_id: users(:engineer).id).count
    get api_v1_upload_path(upload)
    assert_equal "Contractor A", json["uploaded_by"]
    get api_v1_mapping_rules_path
    assert_equal [ "Programme Engineer" ], json["rules"].map { |r| r["approved_by"] }
  end

  test "only admins reach the admin endpoints" do
    sign_in_as users(:owner)
    get api_v1_admin_users_path
    assert_response :forbidden
    post api_v1_admin_programmes_path, params: { name: "X", code: "Xx" }, as: :json
    assert_response :forbidden
    delete api_v1_admin_user_path(users(:contractor_a))
    assert_response :forbidden
    assert User.exists?(users(:contractor_a).id)
  end

  test "an admin promotes an approved rule to every programme; it replaces the global rule with the same source key" do
    rule = approved_rule(programmes(:demo))
    old_global = approved_rule(nil)

    post promote_api_v1_mapping_rule_path(rule)
    assert_response :ok
    assert_schema("MappingRule", json)
    assert_nil json["programme_id"]
    assert_equal "superseded", old_global.reload.status

    field = UploadFields::Field.new(nil, nil, "g1", "IfcWall", nil, "Other", "Workset", nil, "Workset1", "instance")
    matcher = LibraryMatcher.new(programme_id: programmes(:other).id, source_tool: "revit", rules: MappingRule.where(status: "approved"))
    assert_equal rule, matcher.match(field), "the promoted rule now serves another programme"

    post promote_api_v1_mapping_rule_path(rule)
    assert_equal [ 422, "not_reviewable" ], [ response.status, json.dig("error", "code") ]
  end

  test "proposed, safety-critical and extension rules cannot be promoted, and only admins promote" do
    load_reference!
    proposed = MappingRule.create!(programme: programmes(:demo), source_pset: "Other", source_prop: "A", outcome: "keep")
    fire = Concept.find_by!(uri: "ifc4x3:Pset_DoorCommon.FireRating")
    safety = approved_rule(programmes(:demo), outcome: "property", targets: [ { "concept_id" => fire.id, "transforms" => [] } ], safety_critical: true)
    tag = Concept.extension_for!(programmes(:demo), "asset-tag")
    extension = approved_rule(programmes(:demo), outcome: "extension", targets: [ { "concept_id" => tag.id, "transforms" => [] } ])

    { proposed => "only an approved rule", safety => "safety-critical", extension => "programme extensions" }.each do |rule, reason|
      post promote_api_v1_mapping_rule_path(rule)
      assert_equal 422, response.status
      assert_includes json.dig("error", "message"), reason
    end

    sign_in_as users(:engineer)
    post promote_api_v1_mapping_rule_path(approved_rule(programmes(:demo), source_prop: "Phase"))
    assert_response :forbidden
  end

  private
    def approved_rule(programme, outcome: "keep", targets: [], safety_critical: false, source_prop: "Workset")
      MappingRule.create!(programme: programme, source_tool: "revit", source_pset: "Other", source_prop: source_prop, outcome: outcome,
        targets: targets, safety_critical: safety_critical, status: "approved", approved_by: users(:engineer),
        approved_by_name: users(:engineer).name, approved_at: 1.day.ago)
    end
end
