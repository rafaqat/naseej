from testdata.profile import profile_file


def test_profile_of_the_damaged_demo_model(samples):
    row = profile_file(str(samples["contractor_a"].path))
    assert {
        k: row[k] for k in ("schema", "authoring_tool", "element_count", "proxies", "doors", "ac_like_count")
    } == {
        "schema": "IFC4X3",
        "authoring_tool": "Autodesk Revit 2025 (ENU)",
        "element_count": 22,
        "proxies": 6,
        "doors": 6,
        "ac_like_count": 4,
    }
    assert row["undefined_predefined_type"] == 12
    assert set(row["top_custom_sets"]) == {
        "Other",
        "Phasing",
        "Identity Data",
        "Dimensions",
        "Mechanical",
        "Structural",
    }
    assert row["fire_properties"] == []
    assert row["ac_like_names"] == ["AC-01", "AC-02", "AC-03", "AC-04"]
