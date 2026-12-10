class Programme < ApplicationRecord
  has_many :uploads, dependent: :destroy
  has_many :rule_sets, dependent: :destroy
  has_many :mapping_rules, dependent: :destroy
  has_many :concepts, dependent: :destroy

  validates :name, presence: true
  validates :code, presence: true, uniqueness: true, format: { with: /\A[A-Za-z][A-Za-z0-9_]*\z/ }

  def active_rule_set
    rule_sets.find_by(active: true)
  end
end
