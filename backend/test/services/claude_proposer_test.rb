require "test_helper"

class ClaudeProposerTest < ActiveSupport::TestCase
  Message = Struct.new(:content, :stop_reason)
  Block = Struct.new(:type, :text)

  class FakeClient
    attr_reader :requests

    def initialize(answers)
      @answers = answers
      @requests = []
    end

    def messages = self

    def create(**request)
      @requests << request
      Message.new([ Block.new(:text, @answers.shift.to_json) ], :end_turn)
    end
  end

  def group(id, prop, samples: [ "a", "b", "c", "d" ])
    ProposalGroup.new(id: id, source_tool: "revit", source_pset: "Mechanical", source_prop: prop, source_unit: nil,
      ifc_classes: [ "IfcBuildingElementProxy" ], samples: samples, element_count: 4)
  end

  test "batches groups by 25, asks for structured JSON and parses args_json" do
    answer = ->(ids) { { groups: ids.map { |id| { group_id: id, proposals: [ { outcome: "property", confidence: 0.9, rationale: "r",
      targets: [ { concept_uri: "ifc4x3:X.Y", extension_name: "", transforms: [ { name: "unit", args_json: '{"from":"kW","to":"W"}' } ] } ] } ] } } } }
    client = FakeClient.new([ answer.call((1..25).map { |i| "g#{i}" }), answer.call([ "g26" ]) ])
    log = StringIO.new
    proposer = Proposers::Claude.new(client: client, model: "claude-test", log: Logger.new(log))

    answers = proposer.propose((1..26).map { |i| [ group("g#{i}", "Cooling_#{i}"), [] ] })

    assert_equal 2, client.requests.size
    request = client.requests.first
    assert_equal [ "claude-test", :json_schema ], [ request[:model], request.dig(:output_config, :format, :type) ]
    payload = JSON.parse(request[:messages].first[:content])
    assert_equal 25, payload["groups"].size
    assert_equal({ "group_id" => "g1", "source_pset" => "Mechanical", "source_prop" => "Cooling_1", "source_unit" => nil,
                   "ifc_classes" => [ "IfcBuildingElementProxy" ], "sample_values" => [ "a", "b", "c" ], "candidates" => [] },
      payload["groups"].first)
    assert_equal [ { "outcome" => "property", "confidence" => 0.9, "rationale" => "r",
                     "targets" => [ { "concept_uri" => "ifc4x3:X.Y", "transforms" => [ { "name" => "unit", "args" => { "from" => "kW", "to" => "W" } } ] } ] } ],
      answers["g26"]
    assert_includes log.string, '"event":"ai_request"'
    assert_includes log.string, '"event":"ai_response"'
  end

  test "an unreadable answer yields no proposals, which become no_match downstream" do
    client = FakeClient.new([ "not json" ])
    def client.create(**request)
      @requests << request
      Message.new([ Block.new(:text, "not json") ], :end_turn)
    end
    assert_equal({}, Proposers::Claude.new(client: client, log: Logger.new(nil)).propose([ [ group("g1", "X"), [] ] ]))
  end
end
