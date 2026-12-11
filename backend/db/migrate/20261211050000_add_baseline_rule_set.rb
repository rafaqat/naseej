# One global baseline rule set (model hygiene) checked beside each programme's own rules.
class AddBaselineRuleSet < ActiveRecord::Migration[8.1]
  def change
    add_column :rule_sets, :kind, :string, null: false, default: "programme"
    change_column_null :rule_sets, :programme_id, true
    add_check_constraint :rule_sets, "kind IN ('programme', 'baseline')", name: "rule_sets_kind"
    add_check_constraint :rule_sets, "(kind = 'baseline') = (programme_id IS NULL)", name: "rule_sets_programme_unless_baseline"
    add_index :rule_sets, :kind, unique: true, where: "kind = 'baseline'", name: "index_rule_sets_one_baseline"

    remove_index :check_results, %i[upload_id phase], unique: true
    add_index :check_results, %i[upload_id rule_set_id phase], unique: true

    add_column :elements, :fails_programme_rules, :boolean, null: false, default: false
    add_column :scorecards, :hygiene_pass_rate_before, :float
    add_column :scorecards, :hygiene_pass_rate_after, :float
  end
end
