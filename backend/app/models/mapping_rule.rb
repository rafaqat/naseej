class MappingRule < ApplicationRecord
  OUTCOMES = %w[property classify transform extension keep no_match].freeze
  STATUSES = %w[proposed approved rejected superseded].freeze
  SOURCE_KEY = %i[source_tool source_manufacturer source_pset source_prop source_unit applies_to_ifc_class].freeze

  class NotReviewable < StandardError; end

  belongs_to :programme, optional: true
  belongs_to :approved_by, class_name: "User", optional: true
  has_many :mapping_proposals, dependent: :delete_all
  has_many :mapping_applications, dependent: :restrict_with_error

  validates :outcome, inclusion: { in: OUTCOMES }
  validates :status, inclusion: { in: STATUSES }
  validates :proposed_by, inclusion: { in: %w[ai user] }
  validates :confidence, numericality: { in: 0..1 }
  validates :source_pset, :source_prop, presence: true

  STATUSES.each { |s| define_method(:"#{s}?") { status == s } }

  scope :with_source_key, ->(key) { where(key.slice(*SOURCE_KEY)) }

  def source_key
    slice(*SOURCE_KEY).symbolize_keys
  end

  def concept_ids
    targets.map { |t| t["concept_id"] }
  end

  def resolved_targets(concepts = Concept.where(id: concept_ids).index_by(&:id))
    targets.map { |t| { concept: concepts.fetch(t["concept_id"]), transforms: t["transforms"] } }
  end

  # Rules for the same source key in the same programme: the alternatives a reviewer chooses between.
  def siblings
    MappingRule.with_source_key(source_key).where(programme_id: programme_id).where.not(id: id)
  end

  def approve!(by:)
    raise NotReviewable, "only a proposed rule can be approved" unless proposed?
    raise NotReviewable, "a no_match rule needs a correction before approval" if outcome == "no_match"
    affected = nil
    transaction do
      affected = siblings.where(status: "proposed").pluck(:id)
      siblings.where(status: "proposed").update_all(status: "rejected", updated_at: Time.current)
      siblings.where(status: "approved").update_all(status: "superseded", updated_at: Time.current)
      update!(status: "approved", approved_by: by, approved_at: Time.current)
    end
    release_uploads([ id, *affected ])
    self
  end

  def reject!
    raise NotReviewable, "only a proposed rule can be rejected" unless proposed?
    update!(status: "rejected")
    release_uploads([ id ])
    self
  end

  private
    def release_uploads(rule_ids)
      upload_ids = MappingProposal.where(mapping_rule_id: rule_ids).select(:upload_id)
      Upload.where(id: upload_ids, status: "awaiting_review").find_each(&:release_from_review!)
    end
end
