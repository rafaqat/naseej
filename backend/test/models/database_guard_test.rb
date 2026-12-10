require "test_helper"

class DatabaseGuardTest < ActiveSupport::TestCase
  test "tests run against naseej_test even when the repo .env sets DATABASE_URL" do
    assert_nil ENV["DATABASE_URL"]
    assert_match(/\Anaseej_test(_\d+)?\z/, ActiveRecord::Base.connection.current_database)
  end
end
