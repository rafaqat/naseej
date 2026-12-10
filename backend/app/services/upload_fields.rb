# The non-standard property values of one upload, with the element context the library key needs.
module UploadFields
  Field = Data.define(:property_value_id, :element_id, :global_id, :ifc_class, :manufacturer,
                      :pset_name, :prop_name, :unit, :value, :source) do
    def group_key
      [ pset_name, prop_name, unit ]
    end
  end

  COLUMNS = %w[property_values.id elements.id elements.global_id elements.ifc_class elements.manufacturer
               property_values.pset_name property_values.prop_name property_values.unit property_values.value
               property_values.source].freeze

  def self.nonstandard(upload)
    PropertyValue.joins(:element)
      .where(elements: { upload_id: upload.id }, is_standard: false)
      .order("elements.global_id", "property_values.pset_name", "property_values.prop_name")
      .pluck(*COLUMNS.map { |c| Arel.sql(c) })
      .map { |row| Field.new(*row) }
  end
end
