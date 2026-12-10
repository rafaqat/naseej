class RuleSet < ApplicationRecord
  belongs_to :programme
  has_many :check_results, dependent: :restrict_with_error
  has_one_attached :ids_file

  validates :name, presence: true

  def self.count_specifications(xml)
    xml.scan(/<(?:\w+:)?specification[\s>]/).size
  end

  def activate!
    transaction do
      programme.rule_sets.where.not(id: id).update_all(active: false)
      update!(active: true)
    end
  end
end
