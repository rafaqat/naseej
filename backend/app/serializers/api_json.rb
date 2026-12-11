# JSON shapes of the public API. Each method returns one schema from backend/openapi.yaml.
module ApiJson
  module_function

  def company(company)
    company.slice(:id, :name, :kind).symbolize_keys
  end

  def user(user)
    { id: user.id, email: user.email_address, name: user.name, role: user.role, company: company(user.company) }
  end

  def programme(programme)
    programme.slice(:id, :name, :description, :code).symbolize_keys
  end

  def upload(upload, pending_review_count: upload.pending_review_count)
    stats = upload.stats.merge("pending_review_count" => pending_review_count)
    {
      id: upload.id, programme_id: upload.programme_id, company: company(upload.company),
      uploaded_by: upload.uploaded_by_name, file_name: upload.file_name, ifc_schema: upload.ifc_schema,
      authoring_tool: upload.authoring_tool, source_tool: upload.source_tool, status: upload.status,
      error: upload.error, stats: stats, has_repaired_file: upload.repaired_file.attached?,
      has_answer_key: upload.answer_key.attached?, schema_check: upload.schema_check, created_at: upload.created_at, updated_at: upload.updated_at
    }
  end

  def element_summary(element, changed:)
    status = if element.fails_programme_rules then "failing" elsif changed then "repaired" else "passing" end
    {
      id: element.id, global_id: element.global_id, ifc_class: element.current_ifc_class,
      original_ifc_class: element.ifc_class, predefined_type: element.current_predefined_type, name: element.name,
      storey: element.storey, changed: changed, issue_count: element.issue_count, status: status
    }
  end

  def property_value(value)
    value.slice(:pset_name, :prop_name, :value, :unit, :value_type, :source, :is_standard).symbolize_keys
  end

  def repaired_property(after, programme)
    pset = case after["kind"]
    when "attribute" then "Attributes"
    when "extension" then "CPset_#{programme.code}"
    else after["pset_name"]
    end
    name = after["kind"] == "attribute" ? after["attribute_name"] : after["prop_name"]
    { pset_name: pset, prop_name: name, value: after["value"], unit: nil, value_type: after["value_type"],
      source: "repair", is_standard: after["kind"].in?(%w[property attribute]) }
  end

  def mapping_application(application)
    application.slice(:id, :mapping_rule_id, :before, :after, :applied_at).symbolize_keys
      .merge(outcome: application.mapping_rule.outcome)
  end

  def concept(concept)
    concept.slice(:id, :uri, :label, :source, :kind, :ifc_class, :attribute_name, :predefined_type, :pset_name,
      :prop_name, :value_type, :unit_kind, :si_unit, :allowed_values, :definition, :doc_url, :set_doc_url, :bsdd_uri)
      .symbolize_keys.merge(is_extension: concept.extension?, safety_critical: concept.safety_critical?)
  end

  def mapping_rules(rules)
    concepts = Concept.where(id: rules.flat_map(&:concept_ids).uniq).index_by(&:id)
    applied = MappingApplication.where(mapping_rule_id: rules.map(&:id)).group(:mapping_rule_id).count
    rules.map { |rule| mapping_rule(rule, concepts: concepts, times_applied: applied.fetch(rule.id, 0)) }
  end

  def mapping_rule(rule, concepts: Concept.where(id: rule.concept_ids).index_by(&:id), times_applied: rule.mapping_applications.count)
    {
      id: rule.id, source: rule.source_key, outcome: rule.outcome,
      targets: rule.resolved_targets(concepts).map { |t| { concept: concept(t[:concept]), transforms: t[:transforms] } },
      status: rule.status, confidence: rule.confidence, rationale: rule.rationale, safety_critical: rule.safety_critical,
      proposed_by: rule.proposed_by, approved_by: rule.approved_by_name, approved_at: rule.approved_at,
      programme_id: rule.programme_id, times_applied: times_applied
    }
  end

  def check_result(result)
    {
      id: result.id, phase: result.phase, rule_set: result.rule_set.slice(:id, :name, :kind).symbolize_keys,
      passed: result.passed, failed: result.failed, pass_rate: result.pass_rate,
      specifications: result.specifications.map { |s| s.slice("name", "status", "applicable", "passed", "failed") },
      has_bcf: result.bcf.attached?
    }
  end

  def scorecard(card)
    card.slice(:id, :upload_id, :created_at, :recovered_props, :auto_recovered_props, :unmapped_props,
      :unmapped_safety_critical, :reclassified_elements, :ids_pass_rate_before, :ids_pass_rate_after,
      :hygiene_pass_rate_before, :hygiene_pass_rate_after, :score,
      :is_generated, :recall, :precision).symbolize_keys
      .merge(company: company(card.company), file_name: card.upload.file_name)
  end

  def rule_set(rule_set)
    rule_set.slice(:id, :name, :kind, :active, :specification_count, :specifications, :created_at).symbolize_keys
  end
end
