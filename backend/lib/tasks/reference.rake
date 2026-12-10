namespace :reference do
  desc "Load data/reference/pset_index.json and entities.json into the concepts table (idempotent)"
  task load: :environment do
    dir = ENV.fetch("REFERENCE_DIR", Rails.root.join("..", "data", "reference").to_s)
    counts = ReferenceLoader.new(dir).call
    puts "Loaded concepts from #{File.expand_path(dir)}: #{counts.map { |kind, n| "#{n} #{kind}" }.join(", ")}"
  rescue ReferenceLoader::Missing => e
    abort e.message
  end
end
