# Prompts and responses of AI calls, for review (SPEC §13). Never contains the API key.
module AiLog
  def self.logger
    @logger ||= ActiveSupport::Logger.new(Rails.root.join("log/ai.log"))
  end
end
