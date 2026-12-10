from __future__ import annotations

import re

import pytest

from app import ifc_read
from tests.conftest import AUTH


@pytest.fixture
def release_exp(tmp_path, monkeypatch):
    exp = tmp_path / "IFC4X3_ADD2.exp"
    exp.write_text(
        "SCHEMA IFC4X3_ADD2;\n\nTYPE IfcAbsorbedDoseMeasure = REAL;\nEND_TYPE;\n", encoding="utf-8"
    )
    monkeypatch.setattr(ifc_read, "official_exp_path", lambda: exp)
    return exp


def test_a_release_file_passes_without_warnings(release_exp):
    assert ifc_read.schema_check("IFC4X3_ADD2") == {
        "file_schema": "IFC4X3_ADD2",
        "official_identifier": "IFC4X3_ADD2",
        "supported": True,
        "warnings": [],
    }


def test_an_older_draft_is_accepted_with_a_warning(release_exp):
    assert ifc_read.schema_check("IFC4X3_RC4") == {
        "file_schema": "IFC4X3_RC4",
        "official_identifier": "IFC4X3_ADD2",
        "supported": True,
        "warnings": [
            "FILE_SCHEMA IFC4X3_RC4 is not the release identifier IFC4X3_ADD2; the file is read as IFC4X3_ADD2"
        ],
    }


def test_ifc2x3_and_ifc4_use_ifcopenshell_names(release_exp):
    assert ifc_read.schema_check("IFC2X3")["official_identifier"] == "IFC2X3"
    assert ifc_read.schema_check("IFC4")["official_identifier"] == "IFC4"
    assert ifc_read.schema_check("IFC2X3")["warnings"] == []


def test_without_the_release_file_the_identifier_comes_from_ifcopenshell(tmp_path, monkeypatch):
    monkeypatch.setattr(ifc_read, "official_exp_path", lambda: tmp_path / "IFC4X3_ADD2.exp")
    assert ifc_read.schema_check("IFC4X3_ADD2")["warnings"] == [
        "IFC4X3_ADD2.exp is not downloaded (run make reference); IFC4X3_ADD2 is IfcOpenShell's name"
    ]


def test_parse_reads_a_4_3_draft_file_and_reports_it(client, samples):
    text = samples["contractor_b"].path.read_text(encoding="utf-8")
    draft = re.sub(r"FILE_SCHEMA\(\('IFC4X3_ADD2'\)\)", "FILE_SCHEMA(('IFC4X3_RC4'))", text, count=1)
    response = client.post(
        "/parse", files={"file": ("rc4.ifc", draft.encode(), "application/octet-stream")}, headers=AUTH
    )
    body = response.json()
    assert response.status_code == 200
    assert body["stats"]["element_count"] == 15
    assert body["header"]["schema"] == "IFC4X3"
    assert body["header"]["schema_check"]["file_schema"] == "IFC4X3_RC4"
    assert (
        "FILE_SCHEMA IFC4X3_RC4 is not the release identifier IFC4X3_ADD2; the file is read as IFC4X3_ADD2"
        in body["header"]["schema_check"]["warnings"]
    )
