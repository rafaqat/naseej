# Worker /parse responses for the demo models in docs/demo-fixtures.md, built in Ruby so tests do not
# need the worker or the generated IFC files.
module DemoModel
  COUNTS = {
    "contractor_a.ifc" => { walls: 8, doors: 6, slabs: 2, ac_units: 4, planters: 2 },
    "contractor_b.ifc" => { walls: 6, doors: 4, slabs: 1, ac_units: 3, planters: 1 }
  }.freeze

  module_function

  def ifc_text(file_name)
    "ISO-10303-21;\nHEADER;\nFILE_NAME('#{file_name}','2026-12-10',(''),(''),'','Autodesk Revit 2025 (ENU)','');\nENDSEC;\nEND-ISO-10303-21;\n"
  end

  def parse_response(file_name)
    counts = COUNTS.fetch(file_name)
    prefix = file_name.delete_suffix(".ifc")
    elements = []
    counts[:ac_units].times { |i| elements << ac_unit(prefix, i + 1) }
    counts[:planters].times { |i| elements << planter(prefix, i + 1) }
    counts[:doors].times { |i| elements << door(prefix, i + 1) }
    counts[:walls].times { |i| elements << wall(prefix, i + 1) }
    counts[:slabs].times { |i| elements << slab(prefix, i + 1) }
    {
      "header" => { "schema" => "IFC4X3", "schema_identifier" => "IFC4X3_ADD2", "originating_system" => "Autodesk Revit 2025 (ENU)",
                    "application" => "Revit", "authoring_tool" => "Autodesk Revit 2025 (ENU)", "file_name" => file_name,
                    "schema_check" => { "file_schema" => "IFC4X3_ADD2", "official_identifier" => "IFC4X3_ADD2", "supported" => true, "warnings" => [] } },
      "elements" => elements,
      "stats" => { "element_count" => elements.size }
    }
  end

  def element(prefix, kind, i, ifc_class, name, properties, **extra)
    {
      "global_id" => "#{prefix}-#{kind}-#{i}", "ifc_class" => ifc_class, "predefined_type" => nil, "object_type" => extra[:object_type],
      "name" => name, "type_global_id" => extra[:type_global_id], "type_class" => extra[:type_class], "type_name" => extra[:object_type],
      "storey" => "Level 1", "manufacturer" => extra[:manufacturer], "properties" => properties
    }
  end

  def prop(pset, name, value, source: "instance", value_type: "IfcLabel")
    { "pset_name" => pset, "prop_name" => name, "value" => value, "unit" => nil, "value_type" => value_type, "source" => source, "set_kind" => "pset" }
  end

  def housekeeping
    [ prop("Other", "Workset", "Workset1"), prop("Phasing", "Phase Created", "New Construction") ]
  end

  def ac_unit(prefix, i)
    element(prefix, "ac", i, "IfcBuildingElementProxy", "AC-0#{i}", [
      prop("Identity Data", "Family", "Split AC 35kW", source: "type"),
      prop("Pset_ManufacturerTypeInformation", "Manufacturer", "Gulf Cool", source: "type"),
      prop("Mechanical", "Cooling_kW_Mfr", 35.0, value_type: "IfcReal"),
      prop("Other", "AssetTag_NEOM", format("NEOM-AC-%04d", i)),
      *housekeeping
    ], object_type: "Split AC 35kW", type_global_id: "#{prefix}-actype", type_class: "IfcBuildingElementProxyType", manufacturer: "Gulf Cool")
  end

  def planter(prefix, i)
    element(prefix, "planter", i, "IfcBuildingElementProxy", "PL-0#{i}", [
      prop("Identity Data", "Family", "Planter Box", source: "type"), prop("Other", "Workset", "Workset1")
    ], object_type: "Planter Box", type_global_id: "#{prefix}-pltype", type_class: "IfcBuildingElementProxyType")
  end

  def door(prefix, i)
    element(prefix, "door", i, "IfcDoor", "D-0#{i}", [
      prop("Identity Data", "FR_Rating", "60 min"), prop("Dimensions", "Size", i.even? ? "1000x2100" : "900x2100"),
      prop("Other", "AssetTag_NEOM", format("NEOM-DR-%04d", i)), *housekeeping
    ])
  end

  def wall(prefix, i)
    element(prefix, "wall", i, "IfcWall", "W-0#{i}", [
      prop("Identity Data", "Ext", i.odd? ? "Yes" : "No"), prop("Phasing", "Status", i.odd? ? "New" : "Existing"), *housekeeping
    ])
  end

  def slab(prefix, i)
    element(prefix, "slab", i, "IfcSlab", "S-0#{i}", [ prop("Structural", "LoadBearing_YN", "Y"), prop("Other", "Workset", "Workset1") ])
  end
end
