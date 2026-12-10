class CheckResult < ApplicationRecord
  PHASES = %w[before_repair after_repair].freeze

  belongs_to :upload
  belongs_to :rule_set
  has_one_attached :report
  has_one_attached :bcf

  validates :phase, inclusion: { in: PHASES }
end
