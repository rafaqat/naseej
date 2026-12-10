require "test_helper"

class ClaudeDrafterTest < ActiveSupport::TestCase
  Message = Struct.new(:content, :stop_reason)
  Block = Struct.new(:type, :text)

  class FakeClient
    attr_reader :requests

    def initialize(answer)
      @answer = answer
      @requests = []
    end

    def messages = self

    def create(**request)
      @requests << request
      Message.new([ Block.new(:text, @answer) ], :end_turn)
    end
  end

  setup { load_reference! }

  def drafter(answer)
    @client = FakeClient.new(answer.is_a?(String) ? answer : answer.to_json)
    Drafters::Claude.new(client: @client, model: "claude-test", log: Logger.new(nil))
  end

  test "sends the text and candidate names, and returns the /ids/build body" do
    answer = { title: "Door fire rating", specifications: [ {
      name: "Every door needs a fire rating", description: "Doors state a fire rating.", entity: "IfcDoor", predefined_type: "",
      requirements: [
        { facet: "property", pset_name: "Pset_DoorCommon", prop_name: "FireRating", value_type: "IfcLabel", name: "", cardinality: "required", value: "" },
        { facet: "attribute", pset_name: "", prop_name: "", value_type: "", name: "OverallWidth", cardinality: "optional", value: "900" }
      ] } ] }

    body = drafter(answer).draft("Every door needs a fire rating", programme: programmes(:demo))

    assert_equal({ "title" => "Door fire rating", "ifc_version" => "IFC4X3_ADD2", "specifications" => [ {
      "name" => "Every door needs a fire rating", "description" => "Doors state a fire rating.",
      "applicability" => { "entity" => "IfcDoor", "predefined_type" => nil },
      "requirements" => [
        { "facet" => "property", "pset_name" => "Pset_DoorCommon", "prop_name" => "FireRating", "value_type" => "IfcLabel", "cardinality" => "required", "value" => nil },
        { "facet" => "attribute", "name" => "OverallWidth", "cardinality" => "optional", "value" => "900" }
      ] } ] }, body)

    request = @client.requests.sole
    assert_equal [ "claude-test", :json_schema ], [ request[:model], request.dig(:output_config, :format, :type) ]
    prompt = JSON.parse(request[:messages].sole[:content])
    assert_equal [ "Every door needs a fire rating", "CPset_DemoProgramme", "IfcDoor" ],
      [ prompt["text"], prompt["programme_pset"], prompt.dig("entities", 0, "name") ]
    assert_includes prompt.dig("entities", 0, "predefined_types"), "DOOR"
    assert_equal({ "pset_name" => "Pset_DoorCommon", "prop_name" => "FireRating", "value_type" => "IfcLabel" },
      prompt.dig("properties", 0).slice("pset_name", "prop_name", "value_type"))
  end

  test "no specifications or an unreadable answer is a failed draft" do
    assert_raises(Drafters::Failed) { drafter({ title: "x", specifications: [] }).draft("Make it nice", programme: programmes(:demo)) }
    assert_raises(Drafters::Failed) { drafter("not json").draft("Make it nice", programme: programmes(:demo)) }
  end
end
