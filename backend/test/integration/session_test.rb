require "test_helper"

class SessionTest < ActionDispatch::IntegrationTest
  test "sign in sets the session cookie and returns the user" do
    post api_v1_session_path, params: { email: "Engineer@naseej.test ", password: "secret-pass" }, as: :json

    assert_response :ok
    assert_equal({ "user" => { "id" => users(:engineer).id, "email" => "engineer@naseej.test", "name" => "Programme Engineer", "role" => "engineer",
                               "company" => { "id" => companies(:pmc).id, "name" => "Programme PMC", "kind" => "pmc" } } }, json)
    assert_match(/session_id=.+; path=\/; expires=.+; httponly; samesite=lax/i, response.headers["Set-Cookie"])

    get api_v1_session_path
    assert_equal "engineer@naseej.test", json.dig("user", "email")
  end

  test "a wrong password gets 401 with an error body" do
    post api_v1_session_path, params: { email: "engineer@naseej.test", password: "nope" }, as: :json
    assert_response :unauthorized
    assert_equal({ "error" => { "code" => "invalid_credentials", "message" => "Wrong email or password." } }, json)
  end

  test "requests without a session get 401" do
    get api_v1_programmes_path
    assert_response :unauthorized
    assert_equal "unauthenticated", json.dig("error", "code")
  end

  test "sign out ends the session" do
    sign_in_as users(:owner)
    delete api_v1_session_path
    assert_response :no_content
    get api_v1_session_path
    assert_response :unauthorized
  end

  test "programmes list includes the code used for CPset names" do
    sign_in_as users(:contractor_a)
    get api_v1_programmes_path
    assert_equal({ "id" => programmes(:demo).id, "name" => "Demo Programme", "description" => "Test programme.", "code" => "DemoProgramme" },
      json["programmes"].find { |p| p["code"] == "DemoProgramme" })
  end
end
