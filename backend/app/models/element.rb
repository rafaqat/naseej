class Element < ApplicationRecord
  belongs_to :upload
  has_many :property_values, dependent: :delete_all
  has_many :mapping_applications, dependent: :delete_all

  scope :changed_by_repair, -> {
    where(id: MappingApplication.select(:element_id)).or(where.not(repaired_ifc_class: nil))
  }

  def changed_by_repair?
    repaired_ifc_class.present? || mapping_applications.exists?
  end

  def current_ifc_class
    repaired_ifc_class || ifc_class
  end

  def current_predefined_type
    repaired_ifc_class ? repaired_predefined_type : predefined_type
  end
end
