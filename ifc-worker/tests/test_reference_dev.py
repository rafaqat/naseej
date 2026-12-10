"""IFC4.x-development and bSDD additions to the reference index (docs/contracts.md §7a)."""

from __future__ import annotations

import json

import pytest

from reference import bsdd, ifc4x_dev
from reference.build_index import (
    OUT,
    apply_bsdd,
    embedding_texts,
    entity_records,
    pick_definition,
    pset_records,
    template_names,
    uml_records,
)

UML = b"""<?xml version="1.0" encoding="UTF-8"?>
<uml:Model xmi:version="20131001" xmlns:xmi="http://www.omg.org/spec/XMI/20131001"
    xmlns:uml="http://www.eclipse.org/uml2/5.0.0/UML" xmi:id="md_X" name="X">
  <packagedElement xmi:type="uml:Package" xmi:id="pk_X" name="X">
    <packagedElement xmi:type="uml:Enumeration" xmi:id="en_PEnum_Mood" name="PEnum_Mood">
      <ownedLiteral xmi:type="uml:EnumerationLiteral" xmi:id="en_PEnum_Mood_CALM" name="CALM"/>
      <ownedLiteral xmi:type="uml:EnumerationLiteral" xmi:id="en_PEnum_Mood_LOUD" name="LOUD"/>
    </packagedElement>
    <packagedElement xmi:type="uml:Class" xmi:id="cl_Pset_DoorCommon" name="Pset_DoorCommon">
      <ownedComment xmi:type="uml:Comment" xmi:id="c0"><body>PSET_TYPEDRIVENOVERRIDE</body></ownedComment>
      <ownedAttribute xmi:type="uml:Property" xmi:id="a0" name="FireRating">
        <type xmi:type="uml:DataType" href="IfcMeasureResource.uml#dt_IfcLabel"/>
      </ownedAttribute>
      <ownedAttribute xmi:type="uml:Property" xmi:id="a1" name="Mood">
        <type xmi:type="uml:Enumeration" href="#en_PEnum_Mood"/>
      </ownedAttribute>
    </packagedElement>
    <packagedElement xmi:type="uml:Class" xmi:id="cl_Pset_SolarShadeCommon" name="Pset_SolarShadeCommon">
      <ownedAttribute xmi:type="uml:Property" xmi:id="a2" name="Angle">
        <type xmi:type="uml:DataType" href="IfcMeasureResource.uml#dt_IfcPlaneAngleMeasure"/>
      </ownedAttribute>
    </packagedElement>
    <packagedElement xmi:type="uml:Dependency" xmi:id="d0" client="cl_Pset_SolarShadeCommon"
        supplier="cl_IfcShadingDeviceTypeEnum_SHUTTER"/>
    <packagedElement xmi:type="uml:Dependency" xmi:id="d1" client="cl_Pset_DoorCommon" supplier="cl_IfcDoor"/>
  </packagedElement>
</uml:Model>"""


def test_a_property_page_gives_its_text_without_the_title():
    page = "AcousticRating\n==============\n\nAcoustic rating for this object.\nIt is provided by code.\n"
    assert ifc4x_dev.markdown_definition(page) == "Acoustic rating for this object.\nIt is provided by code."


def test_the_longer_definition_wins_and_says_where_it_came_from():
    assert pick_definition("Short.", "A longer text.") == ("A longer text.", "ifc4x-development")
    assert pick_definition("The longer text.", "Short.") == ("The longer text.", "ifcopenshell")
    assert pick_definition("Same.", None) == ("Same.", "ifcopenshell")


def test_pset_records_take_the_development_definition_per_property_name():
    longer = (
        "Fire rating for this object. It is given according to the national fire safety classification, "
        "for example EI60."
    )
    records = {r["uri"]: r for r in pset_records({"FireRating": longer})}
    door = records["ifc4x3:Pset_DoorCommon.FireRating"]
    width = records["ifc4x3:Qto_DoorBaseQuantities.Width"]
    assert (door["definition"], door["definition_source"]) == (longer, "ifc4x-development")
    assert width["definition_source"] == "ifcopenshell"


def test_object_typing_pairs_entities_and_the_naming_rule_covers_the_rest():
    typing = ifc4x_dev.object_typing("ApplicableEntity,RelatingType\nIfcDoor,IfcDoorStyle\n")
    entities = {e["name"]: e for e in entity_records(typing)}
    assert typing == {"IfcDoor": "IfcDoorStyle"}
    assert (entities["IfcDoor"]["type_class"], entities["IfcDoor"]["type_class_source"]) == (
        "IfcDoorStyle",
        "object_typing_csv",
    )
    assert (entities["IfcWall"]["type_class"], entities["IfcWall"]["type_class_source"]) == (
        "IfcWallType",
        "naming_rule",
    )
    assert entities["IfcWall"]["bsdd_uri"] is None


def test_uml_concepts_missing_from_the_templates_become_marked_records():
    sets = ifc4x_dev.uml_sets([UML])
    pairs = ifc4x_dev.uml_only(sets, template_names())
    records = uml_records(pairs, {"Mood": "How the door feels."})
    assert [(s.name, p) for s, p in pairs] == [
        ("Pset_DoorCommon", "Mood"),
        ("Pset_SolarShadeCommon", "Angle"),
    ]
    assert records[:1] == [
        {
            "uri": "ifc4x3:Pset_DoorCommon.Mood",
            "pset_name": "Pset_DoorCommon",
            "prop_name": "Mood",
            "set_kind": "pset",
            "value_type": "IfcLabel",
            "property_kind": "enumerated",
            "unit_kind": None,
            "si_unit": None,
            "allowed_values": ["CALM", "LOUD"],
            "applicable": [{"ifc_class": "IfcDoor", "predefined_type": None}],
            "definition": "How the door feels.",
            "definition_source": "ifc4x-development",
            "doc_url": "https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/Mood.htm",
            "set_doc_url": "https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/Pset_DoorCommon.htm",
            "bsdd_uri": None,
            "source_note": "ifc4x-development-uml",
        }
    ]
    assert sets["Pset_SolarShadeCommon"].applicable == [
        {"ifc_class": "IfcShadingDevice", "predefined_type": "SHUTTER"},
        {"ifc_class": "IfcShadingDeviceType", "predefined_type": "SHUTTER"},
    ]


def test_the_change_report_lists_sets_and_properties():
    old = ifc4x_dev.uml_sets([UML])
    new = ifc4x_dev.uml_sets(
        [
            UML.replace(b'name="Angle"', b'name="Tilt"')
            .replace(b"dt_IfcLabel", b"dt_IfcText")
            .replace(b'name="Pset_SolarShadeCommon"', b'name="Pset_SolarShadeCommon2"')
        ]
    )
    assert ifc4x_dev.diff_sets(old, new) == {
        "added": ["Pset_SolarShadeCommon2"],
        "removed": ["Pset_SolarShadeCommon"],
        "changed": ["Pset_DoorCommon.FireRating"],
    }


def test_an_unchanged_pin_reports_no_changes(tmp_path):
    checkout = ifc4x_dev.Checkout(tmp_path, "a" * 40, "a" * 40)
    assert ifc4x_dev.changes(checkout) == {
        "pinned": "a" * 40,
        "latest": "a" * 40,
        "commits": 0,
        "added": [],
        "removed": [],
        "changed": [],
    }


def test_bsdd_uris_come_only_from_the_dictionary_listing():
    pages = [
        {
            "properties": [
                {"code": "FireRating", "uri": "https://identifier.buildingsmart.org/x/prop/FireRating"}
            ]
        },
        {"properties": [{"code": "Broken", "uri": None}]},
    ]
    props = bsdd.codes_from_pages("Properties", pages)
    classes = {"IfcDoor": "https://identifier.buildingsmart.org/x/class/IfcDoor"}
    records = [
        {"prop_name": "FireRating", "bsdd_uri": None},
        {"prop_name": "SensibleCoolingCapacity", "bsdd_uri": None},
    ]
    entities = [{"name": "IfcDoor", "bsdd_uri": None}, {"name": "IfcAudioVisualAppliance", "bsdd_uri": None}]
    assert props == {"FireRating": "https://identifier.buildingsmart.org/x/prop/FireRating"}
    assert apply_bsdd(records, entities, classes, props) == (2, 2)
    assert [r["bsdd_uri"] for r in records + entities] == [
        "https://identifier.buildingsmart.org/x/prop/FireRating",
        None,
        "https://identifier.buildingsmart.org/x/class/IfcDoor",
        None,
    ]


def test_embedding_texts_cover_concepts_with_a_definition():
    records = [
        {
            "uri": "ifc4x3:Pset_DoorCommon.FireRating",
            "prop_name": "FireRating",
            "pset_name": "Pset_DoorCommon",
            "definition": "Fire rating.",
        },
        {"uri": "ifc4x3:Pset_X.Empty", "prop_name": "Empty", "pset_name": "Pset_X", "definition": None},
    ]
    entities = [{"uri": "ifc4x3:IfcDoor", "name": "IfcDoor", "definition": "A door."}]
    assert embedding_texts(records, entities) == {
        "ifc4x3:Pset_DoorCommon.FireRating": "FireRating (Pset_DoorCommon): Fire rating.",
        "ifc4x3:IfcDoor": "IfcDoor: A door.",
    }


@pytest.fixture(scope="module")
def built() -> tuple[dict, dict]:
    index, entities = OUT / "pset_index.json", OUT / "entities.json"
    if not index.exists() or "definition_source" not in index.read_text(encoding="utf-8")[:20000]:
        pytest.skip("run `python -m reference.build_index` with network access first")
    records = {r["uri"]: r for r in json.loads(index.read_text(encoding="utf-8"))["records"]}
    return records, {e["name"]: e for e in json.loads(entities.read_text(encoding="utf-8"))["entities"]}


def test_the_built_index_carries_the_development_and_bsdd_fields(built):
    records, entities = built
    fire = records["ifc4x3:Pset_DoorCommon.FireRating"]
    if fire["bsdd_uri"] is None:
        pytest.skip("the last build ran with --skip-bsdd or without network")
    assert (
        fire["bsdd_uri"] == "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/FireRating"
    )
    assert entities["IfcDoor"]["bsdd_uri"] == (
        "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcDoor"
    )
    assert (entities["IfcDoor"]["type_class"], entities["IfcDoor"]["type_class_source"]) == (
        "IfcDoorType",
        "object_typing_csv",
    )
    assert records["ifc4x3:Pset_DoorCommon.HasDrive"]["definition_source"] == "ifc4x-development"
    assert records["ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity"][
        "bsdd_uri"
    ] == ("https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/SensibleCoolingCapacity")
