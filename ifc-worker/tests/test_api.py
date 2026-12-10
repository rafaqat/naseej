from __future__ import annotations

import json

import ifcopenshell

from tests.conftest import AUTH, IDS_PATH


def upload(name: str, content: bytes) -> dict:
    return {"file": (name, content, "application/octet-stream")}


def test_health_needs_no_token(client):
    response = client.get("/health")
    assert response.json() == {"status": "ok", "ifcopenshell": ifcopenshell.version}


def test_requests_without_the_token_are_rejected(client, samples):
    content = samples["contractor_a"].path.read_bytes()
    wrong = client.post("/parse", files=upload("a.ifc", content), headers={"Authorization": "Bearer nope"})
    missing = client.post("/preview", json={"items": []})
    assert (wrong.status_code, wrong.json()["error"]["code"]) == (401, "UNAUTHORIZED")
    assert (missing.status_code, missing.json()["error"]["code"]) == (401, "UNAUTHORIZED")


def test_parse_returns_header_and_ac_proxies_with_the_family_on_the_type(client, samples):
    response = client.post(
        "/parse", files=upload("contractor_a.ifc", samples["contractor_a"].path.read_bytes()), headers=AUTH
    )
    body = response.json()
    assert response.status_code == 200
    assert body["header"] == {
        "schema": "IFC4X3",
        "schema_identifier": "IFC4X3_ADD2",
        "originating_system": "Autodesk Revit 2025 (ENU)",
        "application": "Revit",
        "authoring_tool": "Autodesk Revit 2025 (ENU)",
        "file_name": "contractor_a.ifc",
        "schema_check": body["header"]["schema_check"],
    }
    check = body["header"]["schema_check"]
    assert (check["file_schema"], check["official_identifier"], check["supported"]) == (
        "IFC4X3_ADD2",
        "IFC4X3_ADD2",
        True,
    )
    assert body["stats"]["element_count"] == 22
    assert body["stats"]["proxy_count"] == 6

    ac = next(e for e in body["elements"] if e["name"] == "AC-01")
    assert {
        k: ac[k]
        for k in (
            "ifc_class",
            "predefined_type",
            "object_type",
            "type_class",
            "type_name",
            "storey",
            "manufacturer",
        )
    } == {
        "ifc_class": "IfcBuildingElementProxy",
        "predefined_type": None,
        "object_type": "Split AC 35kW",
        "type_class": "IfcBuildingElementProxyType",
        "type_name": "Split AC 35kW",
        "storey": "Level 1",
        "manufacturer": "Gulf Cool",
    }
    assert {
        "pset_name": "Identity Data",
        "prop_name": "Family",
        "value": "Split AC 35kW",
        "unit": None,
        "value_type": "IfcLabel",
        "source": "type",
        "set_kind": "pset",
    } in ac["properties"]
    assert {
        "pset_name": "Mechanical",
        "prop_name": "Cooling_kW_Mfr",
        "value": 35.0,
        "unit": None,
        "value_type": "IfcReal",
        "source": "instance",
        "set_kind": "pset",
    } in ac["properties"]


def test_garbage_is_a_client_error_and_the_server_keeps_serving(client, samples):
    garbage = client.post(
        "/parse", files=upload("junk.ifc", b"\x00\x01 this is not an IFC file"), headers=AUTH
    )
    broken = client.post(
        "/parse",
        files=upload(
            "broken.ifc", b"ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCWALL(;;\n"
        ),
        headers=AUTH,
    )
    old = client.post(
        "/parse",
        files=upload("old.ifc", b"ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC2X2_FINAL'));\nENDSEC;\n"),
        headers=AUTH,
    )
    assert (garbage.status_code, garbage.json()["error"]["code"]) == (422, "INVALID_IFC")
    assert (broken.status_code, broken.json()["error"]["code"]) in {
        (422, "INVALID_IFC"),
        (422, "WORKER_CRASHED"),
    }
    assert (old.status_code, old.json()["error"]["code"]) == (422, "UNSUPPORTED_SCHEMA")

    healthy = client.post(
        "/parse", files=upload("b.ifc", samples["contractor_b"].path.read_bytes()), headers=AUTH
    )
    assert healthy.json()["stats"]["element_count"] == 15


def test_a_slow_job_times_out_without_blocking_the_service(client, samples, monkeypatch):
    monkeypatch.setenv("WORKER_TIMEOUT_S", "0.001")
    slow = client.post(
        "/parse", files=upload("a.ifc", samples["contractor_a"].path.read_bytes()), headers=AUTH
    )
    monkeypatch.delenv("WORKER_TIMEOUT_S")
    assert (slow.status_code, slow.json()["error"]["code"]) == (504, "TIMEOUT")
    assert client.get("/health").status_code == 200


def test_preview_returns_each_value_before_and_after(client):
    body = {
        "items": [
            {
                "id": "size",
                "values": ["900x2100", "1000x2100", "900 by 2100"],
                "transforms": [
                    {"name": "split", "args": {"pattern": r"(\d+)\s*[xX]\s*(\d+)", "group": 1}},
                    {"name": "parse_number", "args": {}},
                ],
            },
            {
                "id": "fire",
                "values": ["60 min"],
                "transforms": [{"name": "parse_number"}, {"name": "format", "args": {"template": "EI{}"}}],
            },
        ]
    }
    response = client.post("/preview", json=body, headers=AUTH)
    assert response.json() == {
        "items": [
            {
                "id": "size",
                "results": [
                    {"before": "900x2100", "after": 900, "error": None},
                    {"before": "1000x2100", "after": 1000, "error": None},
                    {"before": "900 by 2100", "after": None, "error": "split: no match for '900 by 2100'"},
                ],
            },
            {"id": "fire", "results": [{"before": "60 min", "after": "EI60", "error": None}]},
        ]
    }


def test_preview_rejects_a_transform_outside_the_closed_list(client):
    body = {"items": [{"id": "x", "values": ["1"], "transforms": [{"name": "python_eval", "args": {}}]}]}
    response = client.post("/preview", json=body, headers=AUTH)
    assert (response.status_code, response.json()["error"]["code"]) == (422, "UNKNOWN_TRANSFORM")


def test_repair_rejects_an_unknown_transform_before_touching_the_file(client, samples):
    plan = {
        "programme_code": "DemoProgramme",
        "operations": [
            {
                "global_id": "x",
                "rule_id": "r1",
                "outcome": "property",
                "source": {"pset_name": "Mechanical", "prop_name": "Cooling_kW_Mfr", "source": "instance"},
                "targets": [
                    {
                        "kind": "extension",
                        "prop_name": "AssetTag",
                        "value_type": "IfcLabel",
                        "transforms": [{"name": "shell"}],
                    }
                ],
            }
        ],
    }
    response = client.post(
        "/repair",
        files=upload("a.ifc", samples["contractor_a"].path.read_bytes()),
        data={"plan": json.dumps(plan)},
        headers=AUTH,
    )
    assert (response.status_code, response.json()["error"]["code"]) == (422, "UNKNOWN_TRANSFORM")


def test_validate_rejects_an_invalid_ids(client, samples):
    files = {
        **upload("a.ifc", samples["contractor_a"].path.read_bytes()),
        "ids": ("bad.ids", b"<ids>nope</ids>", "application/xml"),
    }
    response = client.post("/validate", files=files, headers=AUTH)
    assert (response.status_code, response.json()["error"]["code"]) == (422, "INVALID_IDS")


def test_validate_reports_each_failing_door(client, samples):
    files = {
        **upload("a.ifc", samples["contractor_a"].path.read_bytes()),
        "ids": ("p.ids", IDS_PATH.read_bytes(), "application/xml"),
    }
    body = client.post("/validate", files=files, headers=AUTH).json()
    doors = next(s for s in body["specifications"] if s["name"] == "Doors have a fire rating")
    assert (body["passed"], body["failed"], body["pass_rate"]) == (0, 26, 0.0)
    assert (doors["applicable"], doors["passed"], doors["failed"]) == (6, 0, 6)
    assert {f["ifc_class"] for f in doors["failures"]} == {"IfcDoor"}
    assert body["report"]["title"] == "Demo programme rules"


def test_worker_refuses_requests_when_token_is_unset(client, monkeypatch):
    monkeypatch.delenv("IFC_WORKER_TOKEN")
    response = client.post("/preview", json={"items": []}, headers=AUTH)
    assert (response.status_code, response.json()["error"]["code"]) == (503, "NOT_CONFIGURED")


def test_preview_rejects_overlong_pattern(client):
    body = {
        "items": [
            {"id": "x", "values": ["a"], "transforms": [{"name": "match", "args": {"pattern": "a" * 201}}]}
        ]
    }
    response = client.post("/preview", json=body, headers=AUTH)
    assert (response.status_code, response.json()["error"]["code"]) == (422, "INVALID_TRANSFORM")


def test_preview_times_out_on_catastrophic_regex(client, monkeypatch):
    monkeypatch.setenv("WORKER_TIMEOUT_S", "2")
    body = {
        "items": [
            {
                "id": "x",
                "values": ["a" * 40 + "!"],
                "transforms": [{"name": "match", "args": {"pattern": "^(a+)+$"}}],
            }
        ]
    }
    response = client.post("/preview", json=body, headers=AUTH)
    assert (response.status_code, response.json()["error"]["code"]) == (504, "TIMEOUT")
    assert client.get("/health").status_code == 200
