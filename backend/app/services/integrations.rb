# Chooses the external collaborators. Tests replace them with fakes.
module Integrations
  class << self
    attr_writer :worker, :proposer, :drafter

    def worker
      @worker || Worker::HttpClient.from_env
    end

    def proposer
      @proposer || (ENV["ANTHROPIC_API_KEY"].present? ? Proposers::Claude.new : Proposers::Fake.new)
    end

    def drafter
      @drafter || (ENV["ANTHROPIC_API_KEY"].present? ? Drafters::Claude.new : Drafters::Fake.new)
    end
  end
end
