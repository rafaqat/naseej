# IDS specification summaries, the parse schema check, and names kept when a user is deleted.
class AddBatchTwoColumns < ActiveRecord::Migration[8.1]
  def change
    add_column :rule_sets, :specifications, :jsonb, null: false, default: []
    add_column :uploads, :schema_check, :jsonb

    add_column :uploads, :uploaded_by_name, :string
    add_column :mapping_rules, :approved_by_name, :string
    reversible do |dir|
      dir.up do
        execute "UPDATE uploads SET uploaded_by_name = users.name FROM users WHERE users.id = uploads.uploaded_by_id"
        execute "UPDATE mapping_rules SET approved_by_name = users.name FROM users WHERE users.id = mapping_rules.approved_by_id"
      end
    end
    change_column_null :uploads, :uploaded_by_name, false
    change_column_null :uploads, :uploaded_by_id, true

    remove_foreign_key :uploads, :users, column: :uploaded_by_id
    add_foreign_key :uploads, :users, column: :uploaded_by_id, on_delete: :nullify
    remove_foreign_key :mapping_rules, :users, column: :approved_by_id
    add_foreign_key :mapping_rules, :users, column: :approved_by_id, on_delete: :nullify
  end
end
