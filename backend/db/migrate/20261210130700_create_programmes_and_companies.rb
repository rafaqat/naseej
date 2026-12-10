class CreateProgrammesAndCompanies < ActiveRecord::Migration[8.1]
  def change
    create_table :programmes, id: :uuid do |t|
      t.string :name, null: false
      t.string :code, null: false, index: { unique: true }
      t.text :description, null: false, default: ""
      t.timestamps
    end

    create_table :companies, id: :uuid do |t|
      t.string :name, null: false, index: { unique: true }
      t.string :kind, null: false
      t.timestamps
    end
  end
end
