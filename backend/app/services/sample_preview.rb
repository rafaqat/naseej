# Shows a rule on real sample values, before and after each target's transform chain (SPEC §7c).
# The worker runs the transforms (POST /preview); Rails never re-implements them.
module SamplePreview
  module_function

  # rules: [[key, targets]] where targets are [{ concept:, transforms: }]. Returns { key => samples }.
  def call(rules, values)
    values = values.first(3)
    items = rules.flat_map do |key, targets|
      targets.each_with_index.map { |t, i| { id: "#{key}:#{i}", values: values, transforms: t[:transforms] } }
    end
    results = items.empty? ? {} : Integrations.worker.preview(items).fetch("items").index_by { |item| item["id"] }

    rules.to_h do |key, targets|
      samples = values.each_with_index.map do |value, vi|
        after = targets.each_with_index.map do |t, ti|
          result = results.dig("#{key}:#{ti}", "results", vi) || {}
          { "label" => t[:concept].label, "value" => result["after"], "error" => result["error"] }
        end
        { "before" => value, "after" => after }
      end
      [ key, samples ]
    end
  end
end
