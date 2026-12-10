# Definition embeddings for candidate ranking (SPEC §6, §8 step 3). No vector index: ranking blends the
# cosine similarity into a score over a class-filtered scope, which an approximate index cannot order.
class AddEmbeddingToConcepts < ActiveRecord::Migration[8.1]
  def change
    enable_extension "vector"
    add_column :concepts, :embedding, :vector, limit: 384
  end
end
