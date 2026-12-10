class RuleSet < ApplicationRecord
  belongs_to :programme
  has_many :check_results, dependent: :restrict_with_error
  has_one_attached :ids_file

  validates :name, presence: true

  def self.count_specifications(xml)
    xml.scan(/<(?:\w+:)?specification[\s>]/).size
  end

  # check: the worker's /ids/check response (docs/contracts.md §7b).
  def self.summaries(check)
    Array(check["specifications"]).map { |s| s.slice("name", "applicability", "requirements") }
  end

  def attach_ids(xml, filename:, specifications:)
    self.specifications = specifications
    self.specification_count = specifications.size
    ids_file.attach(io: StringIO.new(xml), filename: filename, content_type: "application/xml", identify: false)
  end

  def activate!
    transaction do
      programme.rule_sets.where.not(id: id).update_all(active: false)
      update!(active: true)
    end
  end
end
