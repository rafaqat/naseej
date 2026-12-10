class CreateConcepts < ActiveRecord::Migration[8.1]
  def change
    create_table :concepts, id: :uuid do |t|
      t.string :uri, null: false, index: { unique: true }
      t.string :source, null: false
      t.string :kind, null: false
      t.string :name, null: false
      t.string :label, null: false
      t.string :ifc_class
      t.string :attribute_name
      t.string :predefined_type
      t.string :pset_name
      t.string :prop_name
      t.string :set_kind
      t.string :value_type
      t.string :unit_kind
      t.string :si_unit
      t.jsonb :allowed_values
      t.jsonb :applicable, null: false, default: []
      t.string :applicable_classes, array: true, null: false, default: []
      t.string :supertypes, array: true, null: false, default: []
      t.text :definition
      t.string :doc_url
      t.string :set_doc_url
      t.string :bsdd_uri
      t.references :programme, foreign_key: true, type: :uuid
      t.string :reference_version
      t.virtual :definition_tsv, type: :tsvector, as: "to_tsvector('english', coalesce(definition, ''))", stored: true
      t.timestamps
    end
    add_index :concepts, :kind
    add_index :concepts, :ifc_class
    add_index :concepts, %i[pset_name prop_name], unique: true, where: "kind = 'property' AND programme_id IS NULL",
      name: "index_concepts_on_standard_property"
    add_index :concepts, :name, using: :gin, opclass: :gin_trgm_ops
    add_index :concepts, :definition_tsv, using: :gin
    add_index :concepts, :applicable_classes, using: :gin
  end
end
