module Drafters
  # Answers from recorded drafts (docs/demo-fixtures.md, "Recorded IDS drafts"). Texts match
  # case-insensitively after trimming and removing a final full stop.
  class Fake
    PATH = Rails.root.join("config/ai/recorded_ids_drafts.json")
    NO_KEY = "Set ANTHROPIC_API_KEY to draft rules from plain language.".freeze

    def self.key(text)
      text.to_s.strip.delete_suffix(".").strip.downcase
    end

    def initialize(path: PATH)
      @drafts = JSON.parse(File.read(path)).fetch("drafts").transform_keys { |text| self.class.key(text) }
    end

    def proposed_by = "fake"

    # Returns the body of the worker's POST /ids/build (docs/contracts.md §7b).
    def draft(text, programme:)
      @drafts.fetch(self.class.key(text)) { raise Unavailable, NO_KEY }
    end
  end
end
