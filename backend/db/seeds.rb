# Demo programme, companies and users (docs/demo-fixtures.md). Safe to run more than once.

programme = Programme.find_or_create_by!(code: "DemoProgramme") do |p|
  p.name = "Demo Programme"
  p.description = "ConTech Hackathon Riyadh demo programme."
end

companies = {
  "Al Bina Contracting" => "contractor",
  "Gulf MEP Contractors" => "contractor",
  "Programme PMC" => "pmc",
  "Programme Owner" => "owner"
}.to_h { |name, kind| [ name, Company.find_or_create_by!(name: name) { |c| c.kind = kind } ] }

[
  [ "contractor.a@naseej.test", "Contractor A", "contractor", "Al Bina Contracting" ],
  [ "contractor.b@naseej.test", "Contractor B", "contractor", "Gulf MEP Contractors" ],
  [ "engineer@naseej.test", "Programme Engineer", "engineer", "Programme PMC" ],
  [ "owner@naseej.test", "Programme Owner", "owner", "Programme Owner" ],
  [ "admin@naseej.test", "Administrator", "admin", "Programme Owner" ]
].each do |email, name, role, company|
  User.find_or_create_by!(email_address: email) do |u|
    u.name = name
    u.role = role
    u.company = companies.fetch(company)
    u.password = "naseej-demo"
  end
end

# Saves the IDS file at path into rule_set and makes it the active one of its kind. Without the worker the
# rule set is saved without specification summaries.
seed_rule_set = lambda do |rule_set, path|
  next puts("Skipped a rule set: #{path.cleanpath} does not exist yet.") unless path.exist?

  xml = path.read
  specifications =
    begin
      check = Integrations.worker.ids_check(xml)
      puts "Warning: the worker finds #{path.basename} invalid: #{Array(check["errors"]).join("; ")}" unless check["valid"]
      RuleSet.summaries(check)
    rescue Worker::Error => e
      puts "Rule set saved without specification summaries (#{e.message}). Run db:seed again with the worker up."
      []
    end
  rule_set.attach_ids(xml, filename: path.basename.to_s, specifications: specifications)
  rule_set.specification_count = RuleSet.count_specifications(xml) if specifications.empty?
  rule_set.save!
  rule_set.activate!
  puts "Seeded rule set '#{rule_set.name}' (#{rule_set.kind}) with #{rule_set.specification_count} specifications."
end

ids_dir = Rails.root.join("..", "data", "ids")
seed_rule_set.call(programme.rule_sets.find_or_initialize_by(name: "Demo programme rules"), ids_dir.join("demo_programme.ids"))
seed_rule_set.call(RuleSet.baseline.first_or_initialize(name: "Baseline model hygiene"), ids_dir.join("baseline_hygiene.ids"))

puts "Seeded #{programme.name} with #{User.count} users."
