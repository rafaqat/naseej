module Drafters
  # No drafter can answer: no API key for this text, or the Claude API could not be reached.
  class Unavailable < StandardError; end
end
