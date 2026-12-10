class CreateChecksAndScorecards < ActiveRecord::Migration[8.1]
  def change
    create_table :rule_sets, id: :uuid do |t|
      t.references :programme, null: false, foreign_key: true, type: :uuid
      t.string :name, null: false
      t.boolean :active, null: false, default: false
      t.integer :specification_count, null: false, default: 0
      t.timestamps
    end

    create_table :check_results, id: :uuid do |t|
      t.references :upload, null: false, foreign_key: { on_delete: :cascade }, type: :uuid, index: false
      t.references :rule_set, null: false, foreign_key: true, type: :uuid
      t.string :phase, null: false
      t.integer :passed, null: false, default: 0
      t.integer :failed, null: false, default: 0
      t.float :pass_rate, null: false, default: 1.0
      t.jsonb :specifications, null: false, default: []
      t.jsonb :failures, null: false, default: []
      t.timestamps
    end
    add_index :check_results, %i[upload_id phase], unique: true

    create_table :scorecards, id: :uuid do |t|
      t.references :upload, null: false, foreign_key: { on_delete: :cascade }, type: :uuid, index: { unique: true }
      t.references :company, null: false, foreign_key: true, type: :uuid
      t.integer :recovered_props, null: false, default: 0
      t.integer :auto_recovered_props, null: false, default: 0
      t.integer :unmapped_props, null: false, default: 0
      t.integer :unmapped_safety_critical, null: false, default: 0
      t.integer :reclassified_elements, null: false, default: 0
      t.float :ids_pass_rate_before
      t.float :ids_pass_rate_after
      t.float :score, null: false, default: 0
      t.boolean :is_generated, null: false, default: false
      t.float :recall
      t.float :precision
      t.timestamps
    end
  end
end
