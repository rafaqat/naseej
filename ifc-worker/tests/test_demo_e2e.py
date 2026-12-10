"""The demo path through the real worker API: parse, repair with the approved rules, validate, score."""

from __future__ import annotations

import base64
import json

import pytest

from tests.conftest import AUTH, IDS_PATH

STATUS_MAP = {"new": "NEW", "existing": "EXISTING", "demolish": "DEMOLISH", "temporary": "TEMPORARY"}
SIZE = r"(\d+)\s*[xX]\s*(\d+)"

# (source pset, source prop) -> (outcome, targets): the approved rules of docs/demo-fixtures.md.
RULES = {
    ("Identity Data", "Family"): (
        "classify",
        [
            {
                "kind": "class",
                "ifc_class": "IfcUnitaryEquipment",
                "predefined_type": "AIRCONDITIONINGUNIT",
                "transforms": [{"name": "match", "args": {"pattern": "split ac|air ?con"}}],
            }
        ],
    ),
    ("Mechanical", "Cooling_kW_Mfr"): (
        "property",
        [
            {
                "kind": "property",
                "pset_name": "Pset_UnitaryEquipmentTypeAirConditioningUnit",
                "prop_name": "SensibleCoolingCapacity",
                "value_type": "IfcPowerMeasure",
                "transforms": [{"name": "unit", "args": {"from": "kW", "to": "W"}}],
            }
        ],
    ),
    ("Other", "AssetTag_NEOM"): (
        "extension",
        [{"kind": "extension", "prop_name": "AssetTag", "value_type": "IfcLabel", "transforms": []}],
    ),
    ("Identity Data", "FR_Rating"): (
        "transform",
        [
            {
                "kind": "property",
                "pset_name": "Pset_DoorCommon",
                "prop_name": "FireRating",
                "value_type": "IfcLabel",
                "transforms": [
                    {"name": "parse_number", "args": {}},
                    {"name": "format", "args": {"template": "EI{}"}},
                ],
            }
        ],
    ),
    ("Dimensions", "Size"): (
        "transform",
        [
            {
                "kind": "attribute",
                "ifc_class": "IfcDoor",
                "attribute_name": attribute,
                "value_type": "IfcPositiveLengthMeasure",
                "transforms": [
                    {"name": "split", "args": {"pattern": SIZE, "group": group}},
                    {"name": "parse_number", "args": {}},
                ],
            }
            for group, attribute in ((1, "OverallWidth"), (2, "OverallHeight"))
        ],
    ),
    ("Identity Data", "Ext"): (
        "property",
        [
            {
                "kind": "property",
                "pset_name": "Pset_WallCommon",
                "prop_name": "IsExternal",
                "value_type": "IfcBoolean",
                "transforms": [{"name": "parse_bool", "args": {}}],
            }
        ],
    ),
    ("Phasing", "Status"): (
        "transform",
        [
            {
                "kind": "property",
                "pset_name": "Pset_WallCommon",
                "prop_name": "Status",
                "value_type": "IfcLabel",
                "transforms": [{"name": "enum_map", "args": {"map": STATUS_MAP}}],
            }
        ],
    ),
    ("Structural", "LoadBearing_YN"): (
        "property",
        [
            {
                "kind": "property",
                "pset_name": "Pset_SlabCommon",
                "prop_name": "LoadBearing",
                "value_type": "IfcBoolean",
                "transforms": [{"name": "parse_bool", "args": {}}],
            }
        ],
    ),
}


def plan_for(parsed: dict) -> dict:
    """What Rails sends: one operation per element field that an approved rule covers."""
    operations = []
    for element in parsed["elements"]:
        for prop in element["properties"]:
            rule = RULES.get((prop["pset_name"], prop["prop_name"]))
            if rule is None:
                continue
            outcome, targets = rule
            operations.append(
                {
                    "global_id": element["global_id"],
                    "rule_id": f"rule-{prop['pset_name']}-{prop['prop_name']}".replace(" ", "_"),
                    "outcome": outcome,
                    "source": {
                        "pset_name": prop["pset_name"],
                        "prop_name": prop["prop_name"],
                        "source": prop["source"],
                    },
                    "targets": targets,
                }
            )
    return {"programme_code": "DemoProgramme", "operations": operations}


def post(client, path, ifc: bytes, name: str, **parts):
    files = {"file": (name, ifc, "application/octet-stream")}
    data = {}
    for key, (file_name, content) in parts.items():
        if file_name is None:
            data[key] = content
        else:
            files[key] = (file_name, content, "application/octet-stream")
    response = client.post(path, files=files, data=data, headers=AUTH)
    assert response.status_code == 200, response.text
    return response.json()


def test_every_recoverable_damage_has_a_rule_pointing_at_its_truth(samples):
    for damage in samples["contractor_a"].answer_key["damages"]:
        expected = damage["expected"]
        if expected["kind"] not in ("property", "attribute"):
            continue
        _, targets = RULES[(damage["damaged"]["pset_name"], damage["damaged"]["prop_name"])]
        named = {
            (t.get("pset_name", "CPset_DemoProgramme"), t.get("prop_name", t.get("attribute_name")))
            for t in targets
        }
        assert (
            expected.get("pset_name", "CPset_DemoProgramme"),
            expected.get("prop_name", expected.get("attribute_name")),
        ) in named


@pytest.mark.parametrize(
    ("profile", "before_rate", "after_passed", "reclassified"),
    [("contractor_a", 0.0, 26, 4), ("contractor_b", 0.0, 18, 3)],
)
def test_repair_raises_the_ids_pass_rate_and_recovers_the_answer_key(
    client, samples, profile, before_rate, after_passed, reclassified
):
    sample = samples[profile]
    original = sample.path.read_bytes()
    ids = ("demo_programme.ids", IDS_PATH.read_bytes())

    parsed = post(client, "/parse", original, sample.path.name)
    before = post(client, "/validate", original, sample.path.name, ids=ids)
    repaired = post(client, "/repair", original, sample.path.name, plan=(None, json.dumps(plan_for(parsed))))
    fixed = base64.b64decode(repaired["file_b64"])
    after = post(client, "/validate", fixed, "repaired.ifc", ids=ids)
    key = ("answer_key.json", json.dumps(sample.answer_key).encode())
    score = post(client, "/score", fixed, "repaired.ifc", answer_key=key)

    assert before["pass_rate"] == before_rate
    assert (after["pass_rate"], after["passed"], after["failed"]) == (1.0, after_passed, 0)
    assert score["recall"] >= 0.9
    assert (score["recall"], score["precision"]) == (1.0, 1.0)
    assert repaired["stats"]["elements_reclassified"] == reclassified
    assert {s["reason"] for s in repaired["skipped"]} == {"match: no match for 'Planter Box'"}


def test_repair_writes_values_and_audit_and_keeps_custom_sets(client, samples):
    sample = samples["contractor_a"]
    original = sample.path.read_bytes()
    parsed = post(client, "/parse", original, sample.path.name)
    plan = plan_for(parsed)
    repaired = post(client, "/repair", original, sample.path.name, plan=(None, json.dumps(plan)))
    reparsed = post(client, "/parse", base64.b64decode(repaired["file_b64"]), "repaired.ifc")

    ac = next(e for e in reparsed["elements"] if e["name"] == "AC-01")
    props = {
        (p["pset_name"], p["prop_name"]): (p["value"], p["value_type"], p["source"]) for p in ac["properties"]
    }
    assert (ac["ifc_class"], ac["predefined_type"], ac["type_class"]) == (
        "IfcUnitaryEquipment",
        "AIRCONDITIONINGUNIT",
        "IfcUnitaryEquipmentType",
    )
    assert props[("Pset_UnitaryEquipmentTypeAirConditioningUnit", "SensibleCoolingCapacity")] == (
        35000.0,
        "IfcPowerMeasure",
        "instance",
    )
    assert props[("CPset_DemoProgramme", "AssetTag")] == ("NEOM-AC-0001", "IfcLabel", "instance")
    assert props[("Mechanical", "Cooling_kW_Mfr")] == (35.0, "IfcReal", "instance")
    assert props[("CPset_ComplianceLayerAudit", "AppliedRuleIds")][0] == (
        "rule-Identity_Data-Family;rule-Mechanical-Cooling_kW_Mfr;rule-Other-AssetTag_NEOM"
    )

    cooling = next(
        a
        for a in repaired["applied"]
        if a["global_id"] == ac["global_id"] and a["before"]["prop_name"] == "Cooling_kW_Mfr"
    )
    assert cooling["after"] == [
        {
            "kind": "property",
            "pset_name": "Pset_UnitaryEquipmentTypeAirConditioningUnit",
            "prop_name": "SensibleCoolingCapacity",
            "value": 35000.0,
        }
    ]
    planter = next(e for e in reparsed["elements"] if e["name"] == "PL-01")
    assert planter["ifc_class"] == "IfcBuildingElementProxy"
