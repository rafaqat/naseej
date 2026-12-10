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


def test_standard_set_names_include_the_ifc_base_quantities():
    from testdata.profile import is_standard

    assert [
        is_standard(n)
        for n in ("Pset_DoorCommon", "Qto_WallBaseQuantities", "BaseQuantities", "Identity Data")
    ] == [
        True,
        True,
        True,
        False,
    ]


def test_corpus_profiles_manual_files_found_on_disk(tmp_path):
    from testdata.corpus import manual_files

    (tmp_path / "molio").mkdir()
    for name in ("molio/house.ifc", "kit.IFC", "notes.txt"):
        (tmp_path / name).write_text("x", encoding="utf-8")
    assert [p.relative_to(tmp_path).as_posix() for p in manual_files(tmp_path)] == [
        "kit.IFC",
        "molio/house.ifc",
    ]
