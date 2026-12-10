"""Per-element classify (docs/contracts.md §7c): AC units and planters under one proxy type."""

from __future__ import annotations

import base64
import json

import ifcopenshell
import ifcopenshell.api.aggregate
import ifcopenshell.api.project
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.type
import ifcopenshell.util.element as element_util
import pytest

from tests.conftest import AUTH

NAMES = {"AC-01": "Split AC 35kW", "AC-02": "Split AC 35kW", "PL-01": "Planter Box"}


@pytest.fixture(scope="module")
def shared_type_model(tmp_path_factory) -> tuple[bytes, dict[str, str], str]:
    model = ifcopenshell.api.project.create_file(version="IFC4X3")
    project = ifcopenshell.api.root.create_entity(model, ifc_class="IfcProject", name="Split")
    storey = ifcopenshell.api.root.create_entity(model, ifc_class="IfcBuildingStorey", name="Level 1")
    ifcopenshell.api.aggregate.assign_object(model, relating_object=project, products=[storey])
    shared = ifcopenshell.api.root.create_entity(
        model, ifc_class="IfcBuildingElementProxyType", name="Generic Model"
    )
    ids = {}
    for name, description in NAMES.items():
        proxy = ifcopenshell.api.root.create_entity(model, ifc_class="IfcBuildingElementProxy", name=name)
        ifcopenshell.api.type.assign_type(model, related_objects=[proxy], relating_type=shared)
        ifcopenshell.api.spatial.assign_container(model, relating_structure=storey, products=[proxy])
        pset = ifcopenshell.api.pset.add_pset(model, product=proxy, name="Identity Data")
        ifcopenshell.api.pset.edit_pset(model, pset=pset, properties={"Description": description})
        ids[name] = proxy.GlobalId
    path = tmp_path_factory.mktemp("split") / "shared.ifc"
    model.write(str(path))
    return path.read_bytes(), ids, shared.GlobalId


def test_classify_moves_only_matching_elements_to_a_copy_of_their_type(client, shared_type_model):
    content, ids, shared_type_id = shared_type_model
    plan = {
        "programme_code": "DemoProgramme",
        "operations": [
            {
                "global_id": global_id,
                "rule_id": "rule-ac",
                "outcome": "classify",
                "source": {"pset_name": "Identity Data", "prop_name": "Description", "source": "instance"},
                "targets": [
                    {
                        "kind": "class",
                        "ifc_class": "IfcUnitaryEquipment",
                        "predefined_type": "AIRCONDITIONINGUNIT",
                        "transforms": [{"name": "match", "args": {"pattern": "split ac|air ?con"}}],
                    }
                ],
            }
            for global_id in ids.values()
        ],
    }
    response = client.post(
        "/repair",
        files={"file": ("shared.ifc", content, "application/octet-stream")},
        data={"plan": json.dumps(plan)},
        headers=AUTH,
    )
    body = response.json()
    repaired = ifcopenshell.file.from_string(base64.b64decode(body["file_b64"]).decode())

    def state(name: str) -> tuple:
        element = repaired.by_guid(ids[name])
        element_type = element_util.get_type(element)
        return (
            element.is_a(),
            element.PredefinedType,
            element_type.is_a(),
            element_type.GlobalId == shared_type_id,
        )

    original = repaired.by_guid(shared_type_id)
    assert response.status_code == 200
    assert body["stats"] == {
        "elements_changed": 2,
        "properties_written": 0,
        "elements_reclassified": 2,
        "types_split": 1,
    }
    assert state("AC-01") == ("IfcUnitaryEquipment", "AIRCONDITIONINGUNIT", "IfcUnitaryEquipmentType", False)
    assert state("AC-02") == ("IfcUnitaryEquipment", "AIRCONDITIONINGUNIT", "IfcUnitaryEquipmentType", False)
    assert state("PL-01") == ("IfcBuildingElementProxy", None, "IfcBuildingElementProxyType", True)
    assert (original.is_a(), [o.Name for o in element_util.get_types(original)]) == (
        "IfcBuildingElementProxyType",
        ["PL-01"],
    )
    ac_type = element_util.get_type(repaired.by_guid(ids["AC-01"]))
    assert sorted(o.Name for o in element_util.get_types(ac_type)) == ["AC-01", "AC-02"]
    assert body["skipped"] == [
        {"global_id": ids["PL-01"], "rule_id": "rule-ac", "reason": "match: no match for 'Planter Box'"}
    ]
