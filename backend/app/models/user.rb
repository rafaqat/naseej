class User < ApplicationRecord
  ROLES = %w[contractor engineer owner admin].freeze

  has_secure_password
  has_many :sessions, dependent: :destroy
  belongs_to :company

  normalizes :email_address, with: ->(e) { e.strip.downcase }

  validates :email_address, presence: true, uniqueness: true
  validates :name, presence: true
  validates :role, inclusion: { in: ROLES }
  validates :password, length: { minimum: 10 }, allow_nil: true

  ROLES.each { |r| define_method(:"#{r}?") { role == r } }

  def can_upload_for?(company)
    admin? || (contractor? && company_id == company.id)
  end

  def can_review?
    engineer?
  end

  def can_see_review_queue?
    engineer? || owner? || admin?
  end

  def can_manage_rule_sets?
    owner? || admin?
  end
end
