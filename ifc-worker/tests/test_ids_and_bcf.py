from __future__ import annotations

import base64
import copy
import io
import json
import re
import zipfile
from pathlib import Path

import pytest

from tests.conftest import AUTH, IDS_PATH

DRAFTS_PATH = Path(__file__).resolve().parents[2] / "backend" / "config" / "ai" / "recorded_ids_drafts.json"


@pytest.fixture(scope="module")
def drafts() -> dict:
    if not DRAFTS_PATH.exists():
        pytest.skip(f"{DRAFTS_PATH} is not in this checkout")
    return json.loads(DRAFTS_PATH.read_text(encoding="utf-8"))["drafts"]


def validate(client, ifc: bytes, ids: bytes, **data) -> dict:
    files = {"file": ("a.ifc", ifc, "application/octet-stream"), "ids": ("p.ids", ids, "application/xml")}
    response = client.post("/validate", files=files, data=data, headers=AUTH)
    assert response.status_code == 200, response.text
    return response.json()


def test_validate_with_bcf_returns_one_bcf_2_1_topic_per_failing_requirement(client, samples):
    body = validate(client, samples["contractor_a"].path.read_bytes(), IDS_PATH.read_bytes(), bcf="true")
    archive = zipfile.ZipFile(io.BytesIO(base64.b64decode(body["bcf_b64"])))
    markups = [name for name in archive.namelist() if name.endswith("/markup.bcf")]
    titles = sorted(re.search(rb"<Title>(.*?)</Title>", archive.read(m)).group(1).decode() for m in markups)

    assert b'VersionId="2.1"' in archive.read("bcf.version")
    assert (body["failed"], len(markups)) == (26, 32)
    assert titles[0].startswith(
        "IfcBuildingElementProxy - AC-01 - The attribute value should not have met the requirement - "
    )


def test_validate_without_bcf_keeps_the_old_shape(client, samples):
    body = validate(client, samples["contractor_a"].path.read_bytes(), IDS_PATH.read_bytes())
    assert sorted(body) == ["failed", "pass_rate", "passed", "report", "specifications"]


def test_validate_rejects_a_bcf_flag_that_is_not_a_boolean(client, samples):
    files = {
        "file": ("a.ifc", samples["contractor_a"].path.read_bytes(), "application/octet-stream"),
        "ids": ("p.ids", IDS_PATH.read_bytes(), "application/xml"),
    }
    response = client.post("/validate", files=files, data={"bcf": "maybe"}, headers=AUTH)
    assert (response.status_code, response.json()["error"]["code"]) == (422, "INVALID_REQUEST")


def check(client, content: bytes) -> dict:
    response = client.post("/ids/check", files={"ids": ("x.ids", content, "application/xml")}, headers=AUTH)
    assert response.status_code == 200, response.text
    return response.json()


def test_ids_check_summarises_the_demo_rules(client):
    body = check(client, IDS_PATH.read_bytes())
    assert (body["valid"], body["errors"], body["ifc_versions"]) == (True, [], ["IFC4X3_ADD2"])
    assert body["specifications"][0] == {
        "name": "Doors have a fire rating",
        "applicability": "IfcDoor",
        "requirements": ["Pset_DoorCommon.FireRating (IfcLabel) required"],
    }
    assert body["specifications"][4]["applicability"] == "IfcUnitaryEquipment/AIRCONDITIONINGUNIT"
    assert body["specifications"][5] == {
        "name": "No unclassified equipment proxies",
        "applicability": "IfcBuildingElementProxy and Name matches AC-.*",
        "requirements": ["Name prohibited"],
    }


def test_ids_check_reports_schema_errors_as_data(client):
    missing_title = b"<ids xmlns='http://standards.buildingsmart.org/IDS'><info/></ids>"
    body = check(client, missing_title)
    assert (body["valid"], body["ifc_versions"], body["specifications"]) == (False, [], [])
    assert [e.split(": ", 1)[1] for e in body["errors"]] == [
        (
            "The content of element '{http://standards.buildingsmart.org/IDS}info' is not complete. "
            "Tag 'ids:title' expected."
        ),
        (
            "The content of element '{http://standards.buildingsmart.org/IDS}ids' is not complete. "
            "Tag 'ids:specifications' expected."
        ),
    ]
    assert check(client, b"hello <ids")["errors"] == [
        "not XML: invalid XML syntax: syntax error: line 1, column 0"
    ]


def build(client, draft: dict):
    return client.post("/ids/build", json=draft, headers=AUTH)


def test_ids_build_turns_each_recorded_draft_into_valid_ids(client, drafts):
    summaries = {}
    for text, draft in drafts.items():
        response = build(client, draft)
        assert response.status_code == 200, response.text
        built = response.json()
        assert (built["valid"], built["errors"]) == (True, [])
        summaries[text] = check(client, built["xml"].encode())["specifications"][0]["requirements"]
    assert summaries == {
        "Every door needs a fire rating": ["Pset_DoorCommon.FireRating (IfcLabel) required"],
        "External walls must say whether they are load bearing": [
            "Pset_WallCommon.IsExternal (IfcBoolean) = true required",
            "Pset_WallCommon.LoadBearing (IfcBoolean) required",
        ],
        "AC units need a cooling capacity and an asset tag": [
            "Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity (IfcPowerMeasure) required",
            "CPset_DemoProgramme.AssetTag (IfcLabel) required",
        ],
    }


def test_a_built_ids_checks_a_model(client, samples, drafts):
    xml = build(client, drafts["Every door needs a fire rating"]).json()["xml"]
    body = validate(client, samples["contractor_a"].path.read_bytes(), xml.encode())
    assert (body["passed"], body["failed"]) == (0, 6)


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (("applicability", "entity", "IfcDoorr"), "unknown entity IfcDoorr in IFC4X3_ADD2"),
        (
            ("applicability", "predefined_type", "HATCH"),
            "unknown predefined type HATCH for IfcDoor in IFC4X3_ADD2",
        ),
        (
            ("requirement", "pset_name", "Pset_DoorCommonX"),
            "unknown property set Pset_DoorCommonX in IFC4X3_ADD2",
        ),
        (
            ("requirement", "prop_name", "FireRatingX"),
            "Pset_DoorCommon has no property FireRatingX in IFC4X3_ADD2",
        ),
        (("requirement", "value_type", "IfcText"), "Pset_DoorCommon.FireRating is IfcLabel, not IfcText"),
    ],
)
def test_ids_build_rejects_names_the_standard_does_not_have(client, drafts, change, message):
    draft = copy.deepcopy(drafts["Every door needs a fire rating"])
    where, key, value = change
    spec = draft["specifications"][0]
    (spec["applicability"] if where == "applicability" else spec["requirements"][0])[key] = value
    response = build(client, draft)
    assert (response.status_code, response.json()["error"]) == (
        422,
        {"code": "INVALID_IDS_DRAFT", "message": message},
    )


def test_ids_build_rejects_an_attribute_the_entity_lacks(client):
    draft = {
        "title": "Doors",
        "ifc_version": "IFC4X3_ADD2",
        "specifications": [
            {
                "name": "Doors have a width",
                "applicability": {"entity": "IfcDoor"},
                "requirements": [{"facet": "attribute", "name": "Widthh", "cardinality": "required"}],
            }
        ],
    }
    response = build(client, draft)
    assert response.json()["error"]["message"] == "IfcDoor has no attribute Widthh in IFC4X3_ADD2"


BILLION_LAUGHS = b"""<?xml version="1.0"?>
<!DOCTYPE ids [
 <!ENTITY lol "lol">
 <!ENTITY lol1 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
 <!ENTITY lol2 "&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;">
 <!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">
 <!ENTITY lol4 "&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;">
 <!ENTITY lol5 "&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;">
 <!ENTITY lol6 "&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;">
 <!ENTITY lol7 "&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;">
 <!ENTITY lol8 "&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;">
 <!ENTITY lol9 "&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;">
]>
<ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>&lol9;</title></info></ids>"""


def test_an_ids_with_an_entity_expansion_is_refused_and_the_server_keeps_serving(client, samples):
    checked = client.post(
        "/ids/check", files={"ids": ("bomb.ids", BILLION_LAUGHS, "application/xml")}, headers=AUTH
    )
    files = {
        "file": ("a.ifc", samples["contractor_b"].path.read_bytes(), "application/octet-stream"),
        "ids": ("bomb.ids", BILLION_LAUGHS, "application/xml"),
    }
    validated = client.post("/validate", files=files, headers=AUTH)
    assert (checked.status_code, checked.json()["error"]["code"]) == (422, "UNSAFE_XML")
    assert (validated.status_code, validated.json()["error"]["code"]) == (422, "UNSAFE_XML")
    assert check(client, IDS_PATH.read_bytes())["valid"] is True
