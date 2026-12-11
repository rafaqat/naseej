ENV["RAILS_ENV"] ||= "test"
require_relative "../config/environment"
require "rails/test_help"

test_database = ActiveRecord::Base.connection_db_config.database
abort "Refusing to run tests against #{test_database}; expected naseej_test." unless test_database.start_with?("naseej_test")
require "webmock/minitest"
require_relative "test_helpers/session_test_helper"
Dir[File.join(__dir__, "support", "*.rb")].each { |f| require f }

WebMock.disable_net_connect!

module ActiveSupport
  class TestCase
    parallelize(workers: :number_of_processors)

    fixtures :all

    setup do
      @worker = FakeWorker.new
      Integrations.worker = @worker
      Integrations.proposer = Proposers::Fake.new
      Integrations.drafter = Drafters::Fake.new
      QueryEmbedding::CACHE.clear
    end

    teardown do
      Integrations.worker = nil
      Integrations.proposer = nil
      Integrations.drafter = nil
    end

    def load_reference!
      ReferenceLoader.new(Pathname(file_fixture_path).join("reference")).call
    end

    def create_baseline!
      RuleSet.create!(kind: "baseline", name: "Baseline model hygiene", specification_count: 14).tap do |rule_set|
        rule_set.ids_file.attach(io: Rails.root.join("..", "data", "ids", "baseline_hygiene.ids").open, filename: "baseline_hygiene.ids")
        rule_set.activate!
      end
    end

    def create_upload(user: users(:contractor_a), programme: programmes(:demo), file_name: "contractor_a.ifc", status: "queued")
      Upload.new(programme: programme, company: user.company, uploaded_by: user, file_name: file_name, status: status).tap do |upload|
        upload.original_file.attach(io: StringIO.new(DemoModel.ifc_text(file_name)), filename: file_name,
          content_type: "application/octet-stream", identify: false)
        upload.save!
      end
    end
  end
end
