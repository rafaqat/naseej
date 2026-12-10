class Concept < ApplicationRecord
  KINDS = %w[class predefined_type attribute property].freeze
  SOURCES = %w[ifc bsdd programme].freeze
  PROXY_CLASS = "IfcBuildingElementProxy".freeze

  belongs_to :programme, optional: true
  has_neighbors :embedding, dimensions: 384

  validates :uri, presence: true, uniqueness: true
  validates :kind, inclusion: { in: KINDS }
  validates :source, inclusion: { in: SOURCES }

  scope :standard, -> { where(programme_id: nil) }
  scope :visible_in, ->(programme_id) { where(programme_id: [ nil, programme_id ].uniq) }

  def self.standard_property_pairs
    standard.where(kind: "property").pluck(:pset_name, :prop_name).to_set
  end

  # Programme extension concept (SPEC §7a), written by the worker to CPset_<programme code>.
  def self.extension_for!(programme, name)
    slug = name.to_s.parameterize
    raise ArgumentError, "extension name is blank" if slug.blank?
    prop_name = slug.split("-").map(&:capitalize).join
    create_with(
      source: "programme", kind: "property", name: prop_name, label: "#{programme.code}.#{prop_name}",
      pset_name: "CPset_#{programme.code}", prop_name: prop_name, value_type: "IfcLabel", programme: programme
    ).find_or_create_by!(uri: "urn:programme:#{programme.id}:#{slug}")
  end

  def extension?
    source == "programme"
  end

  def safety_critical?
    SafetyCritical.concept?(self)
  end

  def classification?
    kind.in?(%w[class predefined_type])
  end

  def repair_target(transforms)
    base = { transforms: transforms }
    if extension?
      base.merge(kind: "extension", prop_name: prop_name, value_type: value_type)
    else
      case kind
      when "property" then base.merge(kind: "property", pset_name: pset_name, prop_name: prop_name, value_type: value_type)
      when "attribute" then base.merge(kind: "attribute", ifc_class: ifc_class, attribute_name: attribute_name, value_type: value_type)
      else base.merge(kind: "class", ifc_class: ifc_class, predefined_type: predefined_type)
      end
    end
  end
end
