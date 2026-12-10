# Checks API responses against backend/openapi.yaml: required keys, no undeclared keys, types, enums and oneOf.
# Small on purpose; it covers the subset of JSON Schema the file uses.
module OpenapiSchema
  DOC = YAML.load_file(Rails.root.join("openapi.yaml"))
  TYPES = { "string" => String, "integer" => Integer, "number" => Numeric, "boolean" => [ true, false ],
            "array" => Array, "object" => Hash, "null" => NilClass }.freeze

  module_function

  def errors(value, schema, path = "$")
    schema = resolve(schema)
    if (branches = schema["oneOf"])
      matching = branches.count { |branch| errors(value, branch, path).empty? }
      return matching == 1 ? [] : [ "#{path}: #{value.inspect} matches #{matching} oneOf branches, not 1" ]
    end
    types = Array(schema["type"])
    return [] if types.empty? && !schema.key?("properties")
    return [ "#{path}: #{value.inspect} is not #{types.join("|")}" ] unless types.empty? || types.any? { |t| type?(value, t) }
    return [ "#{path}: #{value.inspect} not in #{schema["enum"]}" ] if schema["enum"] && !schema["enum"].include?(value)

    case value
    when Hash
      props = schema.fetch("properties", {})
      missing = schema.fetch("required", []) - value.keys
      extra = props.empty? ? [] : value.keys - props.keys
      missing.map { |k| "#{path}.#{k}: missing" } + extra.map { |k| "#{path}.#{k}: not in openapi.yaml" } +
        value.flat_map { |k, v| props[k] ? errors(v, props[k], "#{path}.#{k}") : [] }
    when Array
      schema["items"] ? value.each_with_index.flat_map { |v, i| errors(v, schema["items"], "#{path}[#{i}]") } : []
    else []
    end
  end

  def resolve(schema)
    ref = schema["$ref"]
    ref ? DOC.dig(*ref.delete_prefix("#/").split("/")) : schema
  end

  def type?(value, type)
    expected = TYPES.fetch(type)
    expected.is_a?(Array) ? expected.include?(value) : value.is_a?(expected)
  end
end

module OpenapiAssertions
  def assert_schema(name, value)
    problems = OpenapiSchema.errors(value, { "$ref" => "#/components/schemas/#{name}" })
    assert_empty problems, "response does not match #{name} in openapi.yaml"
  end
end

ActiveSupport.on_load(:action_dispatch_integration_test) { include OpenapiAssertions }
