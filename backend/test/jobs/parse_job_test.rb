require "test_helper"

class ParseJobTest < ActiveJob::TestCase
  setup do
    load_reference!
    @upload = create_upload
  end

  test "stores elements and property values, marks standard pairs and enqueues mapping" do
    assert_enqueued_with(job: MapJob, args: [ @upload ]) { ParseJob.perform_now(@upload) }
    @upload.reload

    assert_equal [ "parsing", "IFC4X3", "revit" ], [ @upload.status, @upload.ifc_schema, @upload.source_tool ]
    assert_equal({ "element_count" => 22, "property_count" => 94, "nonstandard_property_count" => 90 }, @upload.stats)
    ac = @upload.elements.find_by!(global_id: "contractor_a-ac-1")
    assert_equal [ "IfcBuildingElementProxy", "Gulf Cool", "Split AC 35kW" ], [ ac.ifc_class, ac.manufacturer, ac.object_type ]
    cooling = ac.property_values.find_by!(prop_name: "Cooling_kW_Mfr")
    assert_equal [ 35.0, "instance", false ], [ cooling.value, cooling.source, cooling.is_standard ]
    assert ac.property_values.find_by!(prop_name: "Manufacturer").is_standard
    assert_equal "contractor_a.ifc", @worker.requests[:parse].first[:filename]
  end

  test "running twice converges to the same rows" do
    2.times { ParseJob.perform_now(@upload) }
    assert_equal [ 22, 94 ], [ @upload.elements.count, @upload.property_values.count ]
  end

  test "a worker rejection fails the upload with the reason" do
    @worker.parse_error = Worker::Error.new("worker /parse returned 422: schema IFC2X2 is not supported", code: "UNSUPPORTED_SCHEMA", status: 422)
    ParseJob.perform_now(@upload)
    assert_equal [ "failed", "parse: worker /parse returned 422: schema IFC2X2 is not supported" ], [ @upload.reload.status, @upload.error ]
  end

  test "an unreachable worker is retried, not failed" do
    @worker.parse_error = Worker::Unavailable.new("worker /parse unreachable")
    assert_enqueued_with(job: ParseJob) { ParseJob.perform_now(@upload) }
    assert_equal "parsing", @upload.reload.status
  end
end
