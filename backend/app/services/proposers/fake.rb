module Proposers
  # Answers from recorded responses (docs/demo-fixtures.md), keyed by "<source pset>.<source prop>".
  class Fake
    PATH = Rails.root.join("config/ai/recorded_responses.json")

    def initialize(path: PATH)
      @responses = JSON.parse(File.read(path)).fetch("responses")
    end

    # entries: [[ProposalGroup, candidates]]. Returns { group_id => [raw proposal] }.
    def propose(entries)
      entries.to_h do |group, _candidates|
        recorded = @responses["#{group.source_pset}.#{group.source_prop}"]
        [ group.id, recorded || [ { "outcome" => "no_match", "targets" => [], "confidence" => 0.0,
                                    "rationale" => "No recorded response for this field." } ] ]
      end
    end
  end
end
