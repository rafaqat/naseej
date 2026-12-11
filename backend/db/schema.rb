# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_11_050000) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"
  enable_extension "pg_trgm"
  enable_extension "pgcrypto"
  enable_extension "vector"

  create_table "active_storage_attachments", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "name", null: false
    t.string "record_type", null: false
    t.uuid "record_id", null: false
    t.uuid "blob_id", null: false
    t.datetime "created_at", null: false
    t.index ["blob_id"], name: "index_active_storage_attachments_on_blob_id"
    t.index ["record_type", "record_id", "name", "blob_id"], name: "index_active_storage_attachments_uniqueness", unique: true
  end

  create_table "active_storage_blobs", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "key", null: false
    t.string "filename", null: false
    t.string "content_type"
    t.text "metadata"
    t.string "service_name", null: false
    t.bigint "byte_size", null: false
    t.string "checksum"
    t.datetime "created_at", null: false
    t.index ["key"], name: "index_active_storage_blobs_on_key", unique: true
  end

  create_table "active_storage_variant_records", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "blob_id", null: false
    t.string "variation_digest", null: false
    t.index ["blob_id", "variation_digest"], name: "index_active_storage_variant_records_uniqueness", unique: true
  end

  create_table "check_results", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "upload_id", null: false
    t.uuid "rule_set_id", null: false
    t.string "phase", null: false
    t.integer "passed", default: 0, null: false
    t.integer "failed", default: 0, null: false
    t.float "pass_rate", default: 1.0, null: false
    t.jsonb "specifications", default: [], null: false
    t.jsonb "failures", default: [], null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["rule_set_id"], name: "index_check_results_on_rule_set_id"
    t.index ["upload_id", "rule_set_id", "phase"], name: "index_check_results_on_upload_id_and_rule_set_id_and_phase", unique: true
  end

  create_table "companies", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "name", null: false
    t.string "kind", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["name"], name: "index_companies_on_name", unique: true
  end

  create_table "concepts", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "uri", null: false
    t.string "source", null: false
    t.string "kind", null: false
    t.string "name", null: false
    t.string "label", null: false
    t.string "ifc_class"
    t.string "attribute_name"
    t.string "predefined_type"
    t.string "pset_name"
    t.string "prop_name"
    t.string "set_kind"
    t.string "value_type"
    t.string "unit_kind"
    t.string "si_unit"
    t.jsonb "allowed_values"
    t.jsonb "applicable", default: [], null: false
    t.string "applicable_classes", default: [], null: false, array: true
    t.string "supertypes", default: [], null: false, array: true
    t.text "definition"
    t.string "doc_url"
    t.string "set_doc_url"
    t.string "bsdd_uri"
    t.uuid "programme_id"
    t.string "reference_version"
    t.virtual "definition_tsv", type: :tsvector, as: "to_tsvector('english'::regconfig, COALESCE(definition, ''::text))", stored: true
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.vector "embedding", limit: 384
    t.index ["applicable_classes"], name: "index_concepts_on_applicable_classes", using: :gin
    t.index ["definition_tsv"], name: "index_concepts_on_definition_tsv", using: :gin
    t.index ["ifc_class"], name: "index_concepts_on_ifc_class"
    t.index ["kind"], name: "index_concepts_on_kind"
    t.index ["name"], name: "index_concepts_on_name", opclass: :gin_trgm_ops, using: :gin
    t.index ["programme_id"], name: "index_concepts_on_programme_id"
    t.index ["pset_name", "prop_name"], name: "index_concepts_on_standard_property", unique: true, where: "(((kind)::text = 'property'::text) AND (programme_id IS NULL))"
    t.index ["uri"], name: "index_concepts_on_uri", unique: true
  end

  create_table "elements", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "upload_id", null: false
    t.string "global_id", null: false
    t.string "ifc_class", null: false
    t.string "predefined_type"
    t.string "object_type"
    t.string "name"
    t.string "type_global_id"
    t.string "type_class"
    t.string "type_name"
    t.string "storey"
    t.string "manufacturer"
    t.string "repaired_ifc_class"
    t.string "repaired_predefined_type"
    t.integer "issue_count", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "fails_programme_rules", default: false, null: false
    t.index ["upload_id", "global_id"], name: "index_elements_on_upload_id_and_global_id", unique: true
  end

  create_table "mapping_applications", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "upload_id", null: false
    t.uuid "element_id", null: false
    t.uuid "mapping_rule_id", null: false
    t.jsonb "before", default: {}, null: false
    t.jsonb "after", default: [], null: false
    t.datetime "applied_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["element_id"], name: "index_mapping_applications_on_element_id"
    t.index ["mapping_rule_id"], name: "index_mapping_applications_on_mapping_rule_id"
    t.index ["upload_id"], name: "index_mapping_applications_on_upload_id"
  end

  create_table "mapping_proposals", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "upload_id", null: false
    t.uuid "mapping_rule_id", null: false
    t.integer "rank", default: 1, null: false
    t.jsonb "samples", default: [], null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["mapping_rule_id"], name: "index_mapping_proposals_on_mapping_rule_id"
    t.index ["upload_id", "mapping_rule_id"], name: "index_mapping_proposals_on_upload_id_and_mapping_rule_id", unique: true
  end

  create_table "mapping_rules", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "programme_id"
    t.string "source_tool"
    t.string "source_manufacturer"
    t.string "source_pset", null: false
    t.string "source_prop", null: false
    t.string "source_unit"
    t.string "applies_to_ifc_class"
    t.string "outcome", null: false
    t.jsonb "targets", default: [], null: false
    t.string "status", default: "proposed", null: false
    t.float "confidence", default: 0.0, null: false
    t.text "rationale"
    t.boolean "safety_critical", default: false, null: false
    t.string "proposed_by", default: "ai", null: false
    t.uuid "approved_by_id"
    t.datetime "approved_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "approved_by_name"
    t.index ["approved_by_id"], name: "index_mapping_rules_on_approved_by_id"
    t.index ["programme_id"], name: "index_mapping_rules_on_programme_id"
    t.index ["source_pset", "source_prop", "source_unit", "source_tool", "source_manufacturer", "applies_to_ifc_class"], name: "index_mapping_rules_on_source_key"
    t.index ["status"], name: "index_mapping_rules_on_status"
  end

  create_table "programmes", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "name", null: false
    t.string "code", null: false
    t.text "description", default: "", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["code"], name: "index_programmes_on_code", unique: true
  end

  create_table "property_values", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "element_id", null: false
    t.string "pset_name", null: false
    t.string "prop_name", null: false
    t.jsonb "value"
    t.string "unit"
    t.string "value_type"
    t.string "source", null: false
    t.string "set_kind", default: "pset", null: false
    t.boolean "is_standard", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["element_id"], name: "index_property_values_on_element_id"
    t.index ["pset_name", "prop_name"], name: "index_property_values_on_pset_name_and_prop_name"
  end

  create_table "rule_sets", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "programme_id"
    t.string "name", null: false
    t.boolean "active", default: false, null: false
    t.integer "specification_count", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "specifications", default: [], null: false
    t.string "kind", default: "programme", null: false
    t.index ["kind"], name: "index_rule_sets_one_baseline", unique: true, where: "((kind)::text = 'baseline'::text)"
    t.index ["programme_id"], name: "index_rule_sets_on_programme_id"
    t.check_constraint "(kind::text = 'baseline'::text) = (programme_id IS NULL)", name: "rule_sets_programme_unless_baseline"
    t.check_constraint "kind::text = ANY (ARRAY['programme'::character varying, 'baseline'::character varying]::text[])", name: "rule_sets_kind"
  end

  create_table "scorecards", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "upload_id", null: false
    t.uuid "company_id", null: false
    t.integer "recovered_props", default: 0, null: false
    t.integer "auto_recovered_props", default: 0, null: false
    t.integer "unmapped_props", default: 0, null: false
    t.integer "unmapped_safety_critical", default: 0, null: false
    t.integer "reclassified_elements", default: 0, null: false
    t.float "ids_pass_rate_before"
    t.float "ids_pass_rate_after"
    t.float "score", default: 0.0, null: false
    t.boolean "is_generated", default: false, null: false
    t.float "recall"
    t.float "precision"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.float "hygiene_pass_rate_before"
    t.float "hygiene_pass_rate_after"
    t.index ["company_id"], name: "index_scorecards_on_company_id"
    t.index ["upload_id"], name: "index_scorecards_on_upload_id", unique: true
  end

  create_table "sessions", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "user_id", null: false
    t.string "ip_address"
    t.string "user_agent"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id"], name: "index_sessions_on_user_id"
  end

  create_table "solid_queue_batch_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.bigint "batch_id", null: false
    t.datetime "created_at", null: false
    t.index ["batch_id"], name: "index_solid_queue_batch_executions_on_batch_id"
    t.index ["job_id"], name: "index_solid_queue_batch_executions_on_job_id", unique: true
  end

  create_table "solid_queue_batches", force: :cascade do |t|
    t.string "active_job_batch_id"
    t.string "description"
    t.text "on_finish"
    t.text "on_success"
    t.text "on_failure"
    t.text "metadata"
    t.integer "total_jobs", default: 0, null: false
    t.integer "completed_jobs", default: 0, null: false
    t.integer "failed_jobs", default: 0, null: false
    t.datetime "enqueued_at"
    t.datetime "finished_at"
    t.datetime "failed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["active_job_batch_id"], name: "index_solid_queue_batches_on_active_job_batch_id", unique: true
    t.index ["finished_at"], name: "index_solid_queue_batches_on_finished_at"
  end

  create_table "solid_queue_blocked_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.string "concurrency_key", null: false
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.index ["concurrency_key", "priority", "job_id"], name: "index_solid_queue_blocked_executions_for_release"
    t.index ["expires_at", "concurrency_key"], name: "index_solid_queue_blocked_executions_for_maintenance"
    t.index ["job_id"], name: "index_solid_queue_blocked_executions_on_job_id", unique: true
  end

  create_table "solid_queue_claimed_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.bigint "process_id"
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_claimed_executions_on_job_id", unique: true
    t.index ["process_id", "job_id"], name: "index_solid_queue_claimed_executions_on_process_id_and_job_id"
  end

  create_table "solid_queue_failed_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.text "error"
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_failed_executions_on_job_id", unique: true
  end

  create_table "solid_queue_jobs", force: :cascade do |t|
    t.string "queue_name", null: false
    t.string "class_name", null: false
    t.text "arguments"
    t.integer "priority", default: 0, null: false
    t.string "active_job_id"
    t.datetime "scheduled_at"
    t.datetime "finished_at"
    t.string "concurrency_key"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "batch_id"
    t.index ["active_job_id"], name: "index_solid_queue_jobs_on_active_job_id"
    t.index ["batch_id"], name: "index_solid_queue_jobs_on_batch_id"
    t.index ["class_name"], name: "index_solid_queue_jobs_on_class_name"
    t.index ["finished_at"], name: "index_solid_queue_jobs_on_finished_at"
    t.index ["queue_name", "finished_at"], name: "index_solid_queue_jobs_for_filtering"
    t.index ["scheduled_at", "finished_at"], name: "index_solid_queue_jobs_for_alerting"
  end

  create_table "solid_queue_pauses", force: :cascade do |t|
    t.string "queue_name", null: false
    t.datetime "created_at", null: false
    t.index ["queue_name"], name: "index_solid_queue_pauses_on_queue_name", unique: true
  end

  create_table "solid_queue_processes", force: :cascade do |t|
    t.string "kind", null: false
    t.datetime "last_heartbeat_at", null: false
    t.bigint "supervisor_id"
    t.integer "pid", null: false
    t.string "hostname"
    t.text "metadata"
    t.datetime "created_at", null: false
    t.string "name", null: false
    t.index ["last_heartbeat_at"], name: "index_solid_queue_processes_on_last_heartbeat_at"
    t.index ["name", "supervisor_id"], name: "index_solid_queue_processes_on_name_and_supervisor_id", unique: true
    t.index ["supervisor_id"], name: "index_solid_queue_processes_on_supervisor_id"
  end

  create_table "solid_queue_ready_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_ready_executions_on_job_id", unique: true
    t.index ["priority", "job_id"], name: "index_solid_queue_poll_all"
    t.index ["queue_name", "priority", "job_id"], name: "index_solid_queue_poll_by_queue"
  end

  create_table "solid_queue_recurring_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "task_key", null: false
    t.datetime "run_at", null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_recurring_executions_on_job_id", unique: true
    t.index ["task_key", "run_at"], name: "index_solid_queue_recurring_executions_on_task_key_and_run_at", unique: true
  end

  create_table "solid_queue_recurring_tasks", force: :cascade do |t|
    t.string "key", null: false
    t.string "schedule", null: false
    t.string "command", limit: 2048
    t.string "class_name"
    t.text "arguments"
    t.string "queue_name"
    t.integer "priority", default: 0
    t.boolean "static", default: true, null: false
    t.text "description"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["key"], name: "index_solid_queue_recurring_tasks_on_key", unique: true
    t.index ["static"], name: "index_solid_queue_recurring_tasks_on_static"
  end

  create_table "solid_queue_scheduled_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.datetime "scheduled_at", null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_scheduled_executions_on_job_id", unique: true
    t.index ["scheduled_at", "priority", "job_id"], name: "index_solid_queue_dispatch_all"
  end

  create_table "solid_queue_semaphores", force: :cascade do |t|
    t.string "key", null: false
    t.integer "value", default: 1, null: false
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["expires_at"], name: "index_solid_queue_semaphores_on_expires_at"
    t.index ["key", "value"], name: "index_solid_queue_semaphores_on_key_and_value"
    t.index ["key"], name: "index_solid_queue_semaphores_on_key", unique: true
  end

  create_table "uploads", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "programme_id", null: false
    t.uuid "company_id", null: false
    t.uuid "uploaded_by_id"
    t.string "file_name", null: false
    t.string "ifc_schema"
    t.string "authoring_tool"
    t.string "source_tool"
    t.string "status", default: "queued", null: false
    t.text "error"
    t.jsonb "stats", default: {}, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.jsonb "schema_check"
    t.string "uploaded_by_name", null: false
    t.index ["company_id"], name: "index_uploads_on_company_id"
    t.index ["programme_id"], name: "index_uploads_on_programme_id"
    t.index ["uploaded_by_id"], name: "index_uploads_on_uploaded_by_id"
  end

  create_table "users", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "email_address", null: false
    t.string "password_digest", null: false
    t.string "name", null: false
    t.string "role", null: false
    t.uuid "company_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["company_id"], name: "index_users_on_company_id"
    t.index ["email_address"], name: "index_users_on_email_address", unique: true
  end

  add_foreign_key "active_storage_attachments", "active_storage_blobs", column: "blob_id"
  add_foreign_key "active_storage_variant_records", "active_storage_blobs", column: "blob_id"
  add_foreign_key "check_results", "rule_sets"
  add_foreign_key "check_results", "uploads", on_delete: :cascade
  add_foreign_key "concepts", "programmes"
  add_foreign_key "elements", "uploads", on_delete: :cascade
  add_foreign_key "mapping_applications", "elements", on_delete: :cascade
  add_foreign_key "mapping_applications", "mapping_rules"
  add_foreign_key "mapping_applications", "uploads", on_delete: :cascade
  add_foreign_key "mapping_proposals", "mapping_rules", on_delete: :cascade
  add_foreign_key "mapping_proposals", "uploads", on_delete: :cascade
  add_foreign_key "mapping_rules", "programmes"
  add_foreign_key "mapping_rules", "users", column: "approved_by_id", on_delete: :nullify
  add_foreign_key "property_values", "elements", on_delete: :cascade
  add_foreign_key "rule_sets", "programmes"
  add_foreign_key "scorecards", "companies"
  add_foreign_key "scorecards", "uploads", on_delete: :cascade
  add_foreign_key "sessions", "users"
  add_foreign_key "solid_queue_batch_executions", "solid_queue_batches", column: "batch_id", on_delete: :cascade
  add_foreign_key "solid_queue_batch_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_blocked_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_claimed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_failed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_ready_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_recurring_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_scheduled_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "uploads", "companies"
  add_foreign_key "uploads", "programmes"
  add_foreign_key "uploads", "users", column: "uploaded_by_id", on_delete: :nullify
  add_foreign_key "users", "companies"
end
