from __future__ import annotations

import io
import zipfile

import pytest

from reference.build_index import CACHE, annex_sets, differences, entity_records, pset_records, template_sets


@pytest.fixture(scope="module")
def records() -> dict[str, dict]:
    return {r["uri"]: r for r in pset_records()}


def test_ac_sensible_cooling_capacity_applies_to_air_conditioning_units(records):
    record = records["ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity"]
    assert (record["value_type"], record["property_kind"], record["unit_kind"], record["si_unit"]) == (
        "IfcPowerMeasure",
        "single",
        "power",
        "W",
    )
    assert {"ifc_class": "IfcUnitaryEquipment", "predefined_type": "AIRCONDITIONINGUNIT"} in record[
        "applicable"
    ]


def test_door_fire_rating_is_a_label_on_doors(records):
    record = records["ifc4x3:Pset_DoorCommon.FireRating"]
    assert (record["value_type"], record["set_kind"], record["applicable"]) == (
        "IfcLabel",
        "pset",
        [
            {"ifc_class": "IfcDoor", "predefined_type": None},
            {"ifc_class": "IfcDoorType", "predefined_type": None},
        ],
    )


def test_control_type_is_keyed_by_pset_because_its_type_differs(records):
    control = {r["pset_name"]: r for r in records.values() if r["prop_name"] == "ControlType"}
    assert len(control) >= 3
    assert {(r["value_type"], r["property_kind"]) for r in control.values()} == {
        ("IfcLabel", "enumerated"),
        ("IfcLabel", "single"),
    }
    assert "ABSOLUTE" in control["Pset_ControllerTypeFloating"]["allowed_values"]
    assert control["Pset_DamperTypeSmokeDamper"]["allowed_values"] is None


def test_quantities_carry_their_measure(records):
    record = records["ifc4x3:Qto_DoorBaseQuantities.Width"]
    assert (record["set_kind"], record["value_type"], record["unit_kind"]) == (
        "qto",
        "IfcLengthMeasure",
        "length",
    )


def test_entities_hold_elements_with_their_paired_type_and_simple_attributes():
    entities = {e["name"]: e for e in entity_records()}
    door = entities["IfcDoor"]
    assert door["type_class"] == "IfcDoorType"
    assert door["supertypes"][:2] == ["IfcBuiltElement", "IfcElement"]
    assert {
        "uri": "ifc4x3:IfcDoor.OverallWidth",
        "name": "OverallWidth",
        "type": "IfcPositiveLengthMeasure",
        "unit_kind": "length",
        "optional": True,
    } in door["attributes"]
    assert "AIRCONDITIONINGUNIT" in entities["IfcUnitaryEquipment"]["predefined_types"]
    assert "IfcPropertySet" not in entities and "IfcDoorType" in entities


def _annex(*files: tuple[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, xml in files:
            archive.writestr(name, xml)
    return buffer.getvalue()


DOOR_PSD = """<PropertySetDef><Name>Pset_DoorCommon</Name>
<ApplicableTypeValue>IfcDoor,IfcDoorType</ApplicableTypeValue><PropertyDefs>
<PropertyDef><Name>FireRating</Name><PropertyType><TypePropertySingleValue><DataType type="{}"/>
</TypePropertySingleValue></PropertyType></PropertyDef></PropertyDefs></PropertySetDef>"""


def test_cross_check_reports_a_changed_type():
    official = annex_sets(_annex(("Pset_DoorCommon.xml", DOOR_PSD.format("IfcText"))))
    ours = {"Pset_DoorCommon": template_sets()["Pset_DoorCommon"]}
    ours["Pset_DoorCommon"]["props"] = {"FireRating": ("single", "IfcLabel")}
    assert differences(ours, official) == [
        "Pset_DoorCommon.FireRating: IfcOpenShell ('single', 'IfcLabel') != annex-a-psd ('single', 'IfcText')"
    ]


def test_cross_check_against_the_downloaded_release_passes():
    cached = sorted(CACHE.glob("annex-a-psd-*.zip"))
    if not cached:
        pytest.skip("run `python -m reference.build_index` once to download annex-a-psd.zip")
    assert differences(template_sets(), annex_sets(cached[-1].read_bytes())) == []
