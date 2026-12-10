# Embeds a query text with the worker's local model (POST /embed) so ranking can add the cosine similarity
# to each concept's definition embedding (SPEC §8 step 3). Returns nil, and ranking stays lexical, when no
# concept embeddings are loaded or the worker cannot embed. Vectors are cached per text.
module QueryEmbedding
  DIMENSIONS = 384
  CACHE = ActiveSupport::Cache::MemoryStore.new(size: 16.megabytes)

  module_function

  def call(text)
    return nil if text.blank? || !Concept.where.not(embedding: nil).exists?
    CACHE.fetch(Digest::SHA256.hexdigest(text), skip_nil: true) { embed(text) }
  end

  # Score term to add to a lexical rank, with the :embedding bind set by .bind: cosine similarity, or 0
  # when the concept or the query has no embedding.
  SIMILARITY_SQL = "COALESCE(1 - (concepts.embedding <=> CAST(:embedding AS vector)), 0)".freeze

  def bind(vector)
    vector && "[#{vector.join(",")}]"
  end

  def embed(text)
    result = Integrations.worker.embed([ text ])
    vector = result.fetch("vectors").first
    return vector if result["dim"] == DIMENSIONS && vector&.size == DIMENSIONS
    Rails.logger.warn("Query embedding skipped: the worker returned #{result["dim"]} dimensions, not #{DIMENSIONS}")
    nil
  rescue Worker::Error => e
    Rails.logger.warn("Query embedding skipped: #{e.message}")
    nil
  end
end
