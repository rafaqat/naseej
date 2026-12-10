class CreateUploadsAndElements < ActiveRecord::Migration[8.1]
  def change
    create_table :uploads, id: :uuid do |t|
      t.references :programme, null: false, foreign_key: true, type: :uuid
      t.references :company, null: false, foreign_key: true, type: :uuid
      t.references :uploaded_by, null: false, foreign_key: { to_table: :users }, type: :uuid
      t.string :file_name, null: false
      t.string :ifc_schema
      t.string :authoring_tool
      t.string :source_tool
      t.string :status, null: false, default: "queued"
      t.text :error
      t.jsonb :stats, null: false, default: {}
      t.timestamps
    end

    create_table :elements, id: :uuid do |t|
      t.references :upload, null: false, foreign_key: { on_delete: :cascade }, type: :uuid, index: false
      t.string :global_id, null: false
      t.string :ifc_class, null: false
      t.string :predefined_type
      t.string :object_type
      t.string :name
      t.string :type_global_id
      t.string :type_class
      t.string :type_name
      t.string :storey
      t.string :manufacturer
      t.string :repaired_ifc_class
      t.string :repaired_predefined_type
      t.integer :issue_count, null: false, default: 0
      t.timestamps
    end
    add_index :elements, %i[upload_id global_id], unique: true

    create_table :property_values, id: :uuid do |t|
      t.references :element, null: false, foreign_key: { on_delete: :cascade }, type: :uuid
      t.string :pset_name, null: false
      t.string :prop_name, null: false
      t.jsonb :value
      t.string :unit
      t.string :value_type
      t.string :source, null: false
      t.string :set_kind, null: false, default: "pset"
      t.boolean :is_standard, null: false, default: false
      t.timestamps
    end
    add_index :property_values, %i[pset_name prop_name]
  end
end
