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

ids_path = Rails.root.join("..", "data", "ids", "demo_programme.ids")
if ids_path.exist?
  rule_set = programme.rule_sets.find_or_initialize_by(name: "Demo programme rules")
  xml = ids_path.read
  rule_set.specification_count = RuleSet.count_specifications(xml)
  rule_set.ids_file.attach(io: StringIO.new(xml), filename: "demo_programme.ids", content_type: "application/xml", identify: false)
  rule_set.save!
  rule_set.activate!
  puts "Seeded rule set 'Demo programme rules' with #{rule_set.specification_count} specifications."
else
  puts "Skipped the rule set: #{ids_path.cleanpath} does not exist yet."
end

puts "Seeded #{programme.name} with #{User.count} users."
