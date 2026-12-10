module SessionTestHelper
  def sign_in_as(user, password: "secret-pass")
    post api_v1_session_path, params: { email: user.email_address, password: password }, as: :json
    assert_response :ok
  end

  def json
    JSON.parse(response.body)
  end
end

ActiveSupport.on_load(:action_dispatch_integration_test) do
  include SessionTestHelper
end
