# kind programme: an owner's rules for one programme; they set the score. kind baseline: the one global
# model hygiene rule set (data/ids/baseline_hygiene.ids), loaded by db/seeds.rb and reported separately.
class RuleSet < ApplicationRecord
  KINDS = %w[programme baseline].freeze

  belongs_to :programme, optional: true
  has_many :check_results, dependent: :restrict_with_error
  has_one_attached :ids_file

  scope :baseline, -> { where(kind: "baseline") }

  validates :name, presence: true
  validates :kind, inclusion: { in: KINDS }
  validates :programme, presence: true, unless: :baseline?
  validates :programme, absence: true, if: :baseline?

  def self.active_baseline
    baseline.find_by(active: true)
  end

  def self.count_specifications(xml)
    xml.scan(/<(?:\w+:)?specification[\s>]/).size
  end

  # check: the worker's /ids/check response (docs/contracts.md §7b).
  def self.summaries(check)
    Array(check["specifications"]).map { |s| s.slice("name", "applicability", "requirements") }
  end

  def baseline?
    kind == "baseline"
  end

  def attach_ids(xml, filename:, specifications:)
    self.specifications = specifications
    self.specification_count = specifications.size
    ids_file.attach(io: StringIO.new(xml), filename: filename, content_type: "application/xml", identify: false)
  end

  def activate!
    transaction do
      RuleSet.where(kind: kind, programme_id: programme_id).where.not(id: id).update_all(active: false)
      update!(active: true)
    end
  end
end
