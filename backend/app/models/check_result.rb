class CheckResult < ApplicationRecord
  PHASES = %w[before_repair after_repair].freeze

  belongs_to :upload
  belongs_to :rule_set
  has_one_attached :report
  has_one_attached :bcf

  validates :phase, inclusion: { in: PHASES }

  scope :programme_first, -> { joins(:rule_set).in_order_of(:"rule_sets.kind", RuleSet::KINDS) }
end
