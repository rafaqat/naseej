class Upload < ApplicationRecord
  STATUSES = %w[queued parsing mapping awaiting_review repairing checking done failed].freeze
  SCHEMAS = %w[IFC2X3 IFC4 IFC4X3].freeze

  belongs_to :programme
  belongs_to :company
  belongs_to :uploaded_by, class_name: "User", optional: true
  has_many :elements, dependent: :delete_all
  has_many :property_values, through: :elements
  has_many :mapping_proposals, dependent: :delete_all
  has_many :proposed_rules, through: :mapping_proposals, source: :mapping_rule
  has_many :mapping_applications, dependent: :delete_all
  has_many :check_results, dependent: :delete_all
  has_one :scorecard, dependent: :delete

  has_one_attached :original_file
  has_one_attached :repaired_file
  has_one_attached :answer_key

  validates :status, inclusion: { in: STATUSES }
  validates :ifc_schema, inclusion: { in: SCHEMAS }, allow_nil: true

  before_validation(on: :create) { self.uploaded_by_name ||= uploaded_by&.name }
  validates :uploaded_by_name, presence: true

  scope :visible_to, ->(user) { user.contractor? ? where(company_id: user.company_id) : all }

  def advance!(status, **attrs)
    update!(status: status, error: nil, **attrs)
  end

  def fail!(message)
    update!(status: "failed", error: message.to_s.truncate(2000))
  end

  def merge_stats!(values)
    update!(stats: stats.merge(values.stringify_keys))
  end

  def pending_review_count
    proposed_rules.where(status: "proposed").distinct.count
  end

  def self.pending_review_counts(upload_ids)
    MappingProposal.joins(:mapping_rule).where(upload_id: upload_ids, mapping_rules: { status: "proposed" })
      .group(:upload_id).distinct.count(:mapping_rule_id)
  end

  # Moves an upload out of review once no linked rule is still proposed. The conditional update makes
  # concurrent approvals enqueue the repair once.
  def release_from_review!
    return false if pending_review_count.positive?
    claimed = Upload.where(id: id, status: "awaiting_review").update_all(status: "repairing", updated_at: Time.current)
    RepairJob.perform_later(self) if claimed == 1
    claimed == 1
  end
end
