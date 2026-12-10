class Company < ApplicationRecord
  KINDS = %w[contractor owner pmc].freeze

  has_many :users, dependent: :restrict_with_error
  has_many :uploads, dependent: :restrict_with_error

  validates :name, presence: true, uniqueness: true
  validates :kind, inclusion: { in: KINDS }
end
