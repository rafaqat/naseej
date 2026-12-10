namespace :reference do
  desc "Load data/reference/pset_index.json, entities.json and embeddings.json (if present) into the concepts table (idempotent)"
  task load: :environment do
    dir = ENV.fetch("REFERENCE_DIR", Rails.root.join("..", "data", "reference").to_s)
    loader = ReferenceLoader.new(dir)
    counts = loader.call
    puts "Loaded concepts from #{File.expand_path(dir)}: #{counts.map { |kind, n| "#{n} #{kind}" }.join(", ")}"
    if (embedded = loader.load_embeddings)
      puts "Loaded #{embedded} concept embeddings."
    else
      puts "Skipped embeddings: #{File.expand_path("embeddings.json", dir)} not found. Candidate ranking stays lexical."
    end
  rescue ReferenceLoader::Missing, ReferenceLoader::Invalid => e
    abort e.message
  end
end
