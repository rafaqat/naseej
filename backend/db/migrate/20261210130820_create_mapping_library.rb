class CreateMappingLibrary < ActiveRecord::Migration[8.1]
  def change
    create_table :mapping_rules, id: :uuid do |t|
      t.references :programme, foreign_key: true, type: :uuid
      t.string :source_tool
      t.string :source_manufacturer
      t.string :source_pset, null: false
      t.string :source_prop, null: false
      t.string :source_unit
      t.string :applies_to_ifc_class
      t.string :outcome, null: false
      t.jsonb :targets, null: false, default: []
      t.string :status, null: false, default: "proposed"
      t.float :confidence, null: false, default: 0
      t.text :rationale
      t.boolean :safety_critical, null: false, default: false
      t.string :proposed_by, null: false, default: "ai"
      t.references :approved_by, foreign_key: { to_table: :users }, type: :uuid
      t.datetime :approved_at
      t.timestamps
    end
    add_index :mapping_rules, %i[source_pset source_prop source_unit source_tool source_manufacturer applies_to_ifc_class],
      name: "index_mapping_rules_on_source_key"
    add_index :mapping_rules, :status

    create_table :mapping_proposals, id: :uuid do |t|
      t.references :upload, null: false, foreign_key: { on_delete: :cascade }, type: :uuid, index: false
      t.references :mapping_rule, null: false, foreign_key: { on_delete: :cascade }, type: :uuid
      t.integer :rank, null: false, default: 1
      t.jsonb :samples, null: false, default: []
      t.timestamps
    end
    add_index :mapping_proposals, %i[upload_id mapping_rule_id], unique: true

    create_table :mapping_applications, id: :uuid do |t|
      t.references :upload, null: false, foreign_key: { on_delete: :cascade }, type: :uuid
      t.references :element, null: false, foreign_key: { on_delete: :cascade }, type: :uuid
      t.references :mapping_rule, null: false, foreign_key: true, type: :uuid
      t.jsonb :before, null: false, default: {}
      t.jsonb :after, null: false, default: []
      t.datetime :applied_at, null: false
      t.timestamps
    end
  end
end
