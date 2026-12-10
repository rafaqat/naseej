"""Repair and check an IFC2X3 model end to end: a property, an attribute and a classify operation."""

from __future__ import annotations

import base64
import json

import ifcopenshell
import pytest

from testdata.make_ifc2x3 import build_ifc2x3
from tests.conftest import AUTH
from tests.test_demo_e2e import post

IDS_DRAFT = {
    "title": "Legacy rules",
    "ifc_version": "IFC2X3",
    "specifications": [
        {
            "name": "Walls are declared",
            "applicability": {"entity": "IfcWall"},
            "requirements": [
                {
                    "facet": "property",
                    "pset_name": "Pset_WallCommon",
                    "prop_name": "IsExternal",
                    "value_type": "IfcBoolean",
                    "cardinality": "required",
                }
            ],
        },
        {
            "name": "Doors have a width",
            "applicability": {"entity": "IfcDoor"},
            "requirements": [{"facet": "attribute", "name": "OverallWidth", "cardinality": "required"}],
        },
        {
            "name": "Columns are named",
            "applicability": {"entity": "IfcColumn"},
            "requirements": [{"facet": "attribute", "name": "Name", "cardinality": "required"}],
        },
    ],
}


def operation(global_id: str, rule_id: str, outcome: str, source: tuple, target: dict) -> dict:
    pset_name, prop_name, where = source
    return {
        "global_id": global_id,
        "rule_id": rule_id,
        "outcome": outcome,
        "source": {"pset_name": pset_name, "prop_name": prop_name, "source": where},
        "targets": [target],
    }


@pytest.fixture(scope="module")
def legacy(tmp_path_factory) -> bytes:
    path = tmp_path_factory.mktemp("ifc2x3") / "legacy.ifc"
    build_ifc2x3().write(str(path))
    return path.read_bytes()


def test_an_ifc2x3_model_is_repaired_and_passes_an_ifc2x3_ids(client, legacy):
    parsed = post(client, "/parse", legacy, "legacy.ifc")
    ids = {e["name"]: e["global_id"] for e in parsed["elements"]}
    built = client.post("/ids/build", json=IDS_DRAFT, headers=AUTH).json()
    rules = ("legacy.ids", built["xml"].encode())
    plan = {
        "programme_code": "DemoProgramme",
        "operations": [
            operation(
                ids[wall],
                "rule-ext",
                "property",
                ("Identity Data", "Ext", "instance"),
                {
                    "kind": "property",
                    "pset_name": "Pset_WallCommon",
                    "prop_name": "IsExternal",
                    "value_type": "IfcBoolean",
                    "transforms": [{"name": "parse_bool", "args": {}}],
                },
            )
            for wall in ("W-01", "W-02")
        ]
        + [
            operation(
                ids["D-01"],
                "rule-size",
                "transform",
                ("Dimensions", "Size", "instance"),
                {
                    "kind": "attribute",
                    "ifc_class": "IfcDoor",
                    "attribute_name": "OverallWidth",
                    "value_type": "IfcPositiveLengthMeasure",
                    "transforms": [
                        {"name": "split", "args": {"pattern": r"(\d+)\s*[xX]\s*(\d+)", "group": 1}},
                        {"name": "parse_number", "args": {}},
                    ],
                },
            ),
            operation(
                ids["C-01"],
                "rule-column",
                "classify",
                ("Identity Data", "Family", "type"),
                {
                    "kind": "class",
                    "ifc_class": "IfcColumn",
                    "predefined_type": "COLUMN",
                    "transforms": [{"name": "match", "args": {"pattern": "column"}}],
                },
            ),
            operation(
                ids["C-01"],
                "rule-ac",
                "classify",
                ("Identity Data", "Family", "type"),
                {
                    "kind": "class",
                    "ifc_class": "IfcUnitaryEquipment",
                    "predefined_type": "AIRCONDITIONINGUNIT",
                    "transforms": [],
                },
            ),
        ],
    }

    before = post(client, "/validate", legacy, "legacy.ifc", ids=rules)
    repaired = post(client, "/repair", legacy, "legacy.ifc", plan=(None, json.dumps(plan)))
    fixed = base64.b64decode(repaired["file_b64"])
    after = post(client, "/validate", fixed, "repaired.ifc", ids=rules)
    reparsed = {e["name"]: e for e in post(client, "/parse", fixed, "repaired.ifc")["elements"]}
    model = ifcopenshell.file.from_string(fixed.decode())

    assert (parsed["header"]["schema"], parsed["header"]["schema_check"]["official_identifier"]) == (
        "IFC2X3",
        "IFC2X3",
    )
    assert (built["valid"], before["passed"], before["failed"]) == (True, 0, 3)
    assert (after["passed"], after["failed"], after["pass_rate"]) == (4, 0, 1.0)
    assert repaired["skipped"] == [
        {
            "global_id": ids["C-01"],
            "rule_id": "rule-ac",
            "reason": "class: IfcUnitaryEquipment is not in IFC2X3",
        }
    ]
    assert repaired["stats"] == {
        "elements_changed": 4,
        "properties_written": 3,
        "elements_reclassified": 1,
        "types_split": 0,
    }
    assert (reparsed["C-01"]["ifc_class"], reparsed["C-01"]["type_class"]) == ("IfcColumn", "IfcColumnType")
    assert {
        (p["pset_name"], p["prop_name"]): p["value"]
        for p in reparsed["W-01"]["properties"]
        if p["pset_name"] == "Pset_WallCommon"
    } == {("Pset_WallCommon", "IsExternal"): True}
    assert model.by_guid(ids["D-01"]).OverallWidth == 900.0
    assert [e for e in model.by_type("IfcRoot") if e.OwnerHistory is None] == []
