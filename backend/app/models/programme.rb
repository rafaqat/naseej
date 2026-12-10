class Programme < ApplicationRecord
  has_many :uploads, dependent: :destroy
  has_many :rule_sets, dependent: :destroy
  has_many :mapping_rules, dependent: :destroy
  has_many :concepts, dependent: :destroy

  validates :name, presence: true
  validates :code, presence: true, uniqueness: true, format: { with: /\A[A-Za-z][A-Za-z0-9]{1,40}\z/ }
  validate :code_unchanged_once_used, on: :update

  def active_rule_set
    rule_sets.find_by(active: true)
  end

  private
    # Extension concepts and repaired files carry CPset_<code>, so the code is fixed once either exists.
    def code_unchanged_once_used
      return unless code_changed? && (uploads.exists? || concepts.exists?)
      errors.add(:code, "cannot change once the programme has uploads or extension concepts")
    end
end
