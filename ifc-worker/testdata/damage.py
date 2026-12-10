"""Turn a clean model into an exporter-damaged one and record every change in an answer key.

The damage is a table of field moves (`MOVES`) plus a few whole-element damages. Field names follow
docs/demo-fixtures.md exactly, so contractor A and B share them. The answer key shape is
docs/contracts.md §6.
"""

from __future__ import annotations

import random
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import ifcopenshell
import ifcopenshell.api.attribute
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.type
import ifcopenshell.util.element as element_util

from app.ifc_read import predefined_type
from testdata.make_clean import EXTENSION_PSET, restamp_guids

Custom = dict[tuple[str, str], dict[str, ifcopenshell.entity_instance]]


@dataclass(frozen=True)
class Move:
    """A standard property that the exporter wrote to a custom set under another name and format."""

    damage_type: str
    ifc_class: str
    std_pset: str
    std_prop: str
    custom_pset: str
    custom_prop: str
    garble: Callable[[Any], Any]
    custom_type: str = "IfcLabel"


def _yes_no(value: bool) -> str:
    return "Yes" if value else "No"


def _fire_minutes(rating: str) -> str:
    return f"{rating.removeprefix('EI')} min"


MOVES = (
    Move(
        "unit_changed",
        "IfcUnitaryEquipment",
        "Pset_UnitaryEquipmentTypeAirConditioningUnit",
        "SensibleCoolingCapacity",
        "Mechanical",
        "Cooling_kW_Mfr",
        lambda watts: watts / 1000,
        "IfcReal",
    ),
    Move(
        "moved_to_custom_pset",
        "IfcUnitaryEquipment",
        EXTENSION_PSET,
        "AssetTag",
        "Other",
        "AssetTag_NEOM",
        str,
    ),
    Move(
        "moved_to_custom_pset",
        "IfcDoor",
        "Pset_DoorCommon",
        "FireRating",
        "Identity Data",
        "FR_Rating",
        _fire_minutes,
    ),
    Move("moved_to_custom_pset", "IfcDoor", EXTENSION_PSET, "AssetTag", "Other", "AssetTag_NEOM", str),
    Move("moved_to_custom_pset", "IfcWall", "Pset_WallCommon", "IsExternal", "Identity Data", "Ext", _yes_no),
    Move(
        "enum_to_text", "IfcWall", "Pset_WallCommon", "Status", "Phasing", "Status", lambda s: s.capitalize()
    ),
    Move(
        "moved_to_custom_pset",
        "IfcSlab",
        "Pset_SlabCommon",
        "LoadBearing",
        "Structural",
        "LoadBearing_YN",
        lambda b: "Y" if b else "N",
    ),
)

# The Revit category an exporter keeps on an element it wrote as a proxy.
CATEGORIES = {"IfcWall": "Walls", "IfcSlab": "Floors", "IfcDoor": "Doors"}

HOUSEKEEPING = (("Other", "Workset", "Workset1"), ("Phasing", "Phase Created", "New Construction"))


def effective_predefined(element: ifcopenshell.entity_instance) -> str | None:
    return predefined_type(element, element_util.get_type(element))


def _single(value: Any) -> Any:
    return value[0] if isinstance(value, list | tuple) and len(value) == 1 else value


def _pset_entity(product: ifcopenshell.entity_instance, name: str) -> ifcopenshell.entity_instance | None:
    found = element_util.get_pset(product, name, should_inherit=False)
    return product.file.by_id(found["id"]) if found else None


def _remove_prop(
    model: ifcopenshell.file, product: ifcopenshell.entity_instance, pset_name: str, prop: str
) -> None:
    pset = _pset_entity(product, pset_name)
    doomed = [p for p in pset.HasProperties if p.Name == prop]
    pset.HasProperties = [p for p in pset.HasProperties if p.Name != prop]
    for entity in doomed:
        element_util.remove_deep2(model, entity)
    if not pset.HasProperties:
        ifcopenshell.api.pset.remove_pset(model, product=product, pset=pset)


class Damager:
    def __init__(self, model: ifcopenshell.file, rng: random.Random) -> None:
        self.model = model
        self.rng = rng
        self.custom: Custom = {}
        self.damages: list[dict[str, Any]] = []

    def add_custom(
        self, owner: ifcopenshell.entity_instance, pset: str, prop: str, value: Any, ifc_type: str
    ) -> None:
        self.custom.setdefault((owner.GlobalId, pset), {})[prop] = self.model.create_entity(ifc_type, value)

    def record(self, damage_type: str, global_id: str, expected: dict, damaged: dict | None) -> None:
        self.damages.append(
            {"type": damage_type, "global_id": global_id, "expected": expected, "damaged": damaged}
        )

    def move(self, element: ifcopenshell.entity_instance, move: Move) -> None:
        truth = element_util.get_pset(element, move.std_pset, move.std_prop, should_inherit=False)
        if truth is None:
            return
        truth = _single(truth)
        exported = move.garble(truth)
        _remove_prop(self.model, element, move.std_pset, move.std_prop)
        self.add_custom(element, move.custom_pset, move.custom_prop, exported, move.custom_type)
        self.record(
            move.damage_type,
            element.GlobalId,
            {"kind": "property", "pset_name": move.std_pset, "prop_name": move.std_prop, "value": truth},
            {
                "pset_name": move.custom_pset,
                "prop_name": move.custom_prop,
                "value": exported,
                "source": "instance",
            },
        )

    def merge_dimensions(self, door: ifcopenshell.entity_instance) -> None:
        width, height = door.OverallWidth, door.OverallHeight
        merged = f"{width:g}x{height:g}"
        ifcopenshell.api.attribute.edit_attributes(
            self.model, product=door, attributes={"OverallWidth": None, "OverallHeight": None}
        )
        self.add_custom(door, "Dimensions", "Size", merged, "IfcLabel")
        damaged = {"pset_name": "Dimensions", "prop_name": "Size", "value": merged, "source": "instance"}
        for attribute, value in (("OverallWidth", width), ("OverallHeight", height)):
            expected = {
                "kind": "attribute",
                "ifc_class": "IfcDoor",
                "attribute_name": attribute,
                "value": value,
            }
            self.record("merged_dimensions", door.GlobalId, expected, damaged)

    def blank_predefined_type(self, door: ifcopenshell.entity_instance) -> None:
        truth = effective_predefined(door)
        door.PredefinedType = None
        door_type = element_util.get_type(door)
        if door_type is not None:
            door_type.PredefinedType = "NOTDEFINED"
        self.record(
            "value_dropped",
            door.GlobalId,
            {"kind": "none", "attribute_name": "PredefinedType", "value": truth},
            {"attribute_name": "PredefinedType", "value": None},
        )

    def drop(self, element: ifcopenshell.entity_instance, pset: str, prop: str) -> None:
        truth = _single(element_util.get_pset(element, pset, prop, should_inherit=False))
        _remove_prop(self.model, element, pset, prop)
        self.record(
            "value_dropped",
            element.GlobalId,
            {"kind": "none", "pset_name": pset, "prop_name": prop, "value": truth},
            None,
        )

    def export_as_proxies(self, elements: list[ifcopenshell.entity_instance]) -> None:
        """The exporter lost the class: only the family name on the type still says what each element is."""
        truths = [
            (e.GlobalId, {"kind": "class", "ifc_class": e.is_a(), "predefined_type": effective_predefined(e)})
            for e in elements
        ]
        for global_id, truth in truths:
            proxy = self.model.by_guid(global_id)
            if not proxy.is_a("IfcBuildingElementProxy"):
                # reassign_class also converts the type and every other occurrence of that type
                proxy = ifcopenshell.api.root.reassign_class(
                    self.model, product=proxy, ifc_class="IfcBuildingElementProxy"
                )
            proxy.PredefinedType = None
            proxy_type = element_util.get_type(proxy)
            proxy_type.PredefinedType = "NOTDEFINED"
            proxy.ObjectType = proxy_type.Name
            self.add_custom(proxy_type, "Identity Data", "Family", proxy_type.Name, "IfcLabel")
            damaged = {
                "ifc_class": "IfcBuildingElementProxy",
                "pset_name": "Identity Data",
                "prop_name": "Family",
                "value": proxy_type.Name,
                "source": "type",
            }
            self.record("class_in_name_only", global_id, truth, damaged)

    def reclassify_to_proxy(self, element: ifcopenshell.entity_instance) -> None:
        """The exporter wrote this one element as an untyped proxy; only its category still names the class."""
        truth = {
            "kind": "class",
            "ifc_class": element.is_a(),
            "predefined_type": effective_predefined(element),
        }
        category = CATEGORIES[element.is_a()]
        ifcopenshell.api.type.unassign_type(self.model, related_objects=[element])
        proxy = ifcopenshell.api.root.reassign_class(
            self.model, product=element, ifc_class="IfcBuildingElementProxy"
        )
        proxy.PredefinedType = None
        self.add_custom(proxy, "Identity Data", "Category", category, "IfcLabel")
        damaged = {
            "ifc_class": "IfcBuildingElementProxy",
            "pset_name": "Identity Data",
            "prop_name": "Category",
            "value": category,
            "source": "instance",
        }
        self.record("reclassified_to_proxy", proxy.GlobalId, truth, damaged)

    def tag_real_proxy(self, proxy: ifcopenshell.entity_instance) -> None:
        proxy_type = element_util.get_type(proxy)
        self.add_custom(proxy_type, "Identity Data", "Family", proxy_type.Name, "IfcLabel")
        proxy.ObjectType = proxy_type.Name
        damaged = {
            "pset_name": "Identity Data",
            "prop_name": "Family",
            "value": proxy_type.Name,
            "source": "type",
        }
        self.record("housekeeping_added", proxy.GlobalId, {"kind": "none"}, damaged)

    def housekeeping(self, element: ifcopenshell.entity_instance) -> None:
        for pset, prop, value in HOUSEKEEPING:
            self.add_custom(element, pset, prop, value, "IfcLabel")
            damaged = {"pset_name": pset, "prop_name": prop, "value": value, "source": "instance"}
            self.record("housekeeping_added", element.GlobalId, {"kind": "none"}, damaged)

    def write_custom_sets(self) -> None:
        for (global_id, name), properties in self.custom.items():
            owner = self.model.by_guid(global_id)
            pset = ifcopenshell.api.pset.add_pset(self.model, product=owner, name=name)
            ifcopenshell.api.pset.edit_pset(self.model, pset=pset, properties=properties)


def damage_model(
    model: ifcopenshell.file,
    seed: int,
    profile: str,
    clean_file: str,
    proxy_classes: tuple[str, ...] = (),
) -> dict[str, Any]:
    """Damage `model` in place and return its answer key.

    `proxy_classes` names element classes of which half the elements are exported as untyped proxies.
    """
    damager = Damager(model, random.Random(seed))
    elements = sorted(model.by_type("IfcElement"), key=lambda e: e.GlobalId)
    for element in elements:
        for move in MOVES:
            if element.is_a() == move.ifc_class:
                damager.move(element, move)
        if element.is_a("IfcDoor"):
            damager.merge_dimensions(element)
            damager.blank_predefined_type(element)
        damager.housekeeping(element)

    walls = sorted(model.by_type("IfcWall"), key=lambda e: e.GlobalId)
    for wall in damager.rng.sample(walls, k=min(2, len(walls) // 3)):
        damager.drop(wall, "Pset_WallCommon", "ThermalTransmittance")

    for proxy in sorted(model.by_type("IfcBuildingElementProxy"), key=lambda e: e.GlobalId):
        damager.tag_real_proxy(proxy)
    damager.export_as_proxies(sorted(model.by_type("IfcUnitaryEquipment"), key=lambda e: e.GlobalId))
    for ifc_class in proxy_classes:
        candidates = sorted(model.by_type(ifc_class, include_subtypes=False), key=lambda e: e.GlobalId)
        for element in damager.rng.sample(candidates, k=max(1, len(candidates) // 2)):
            damager.reclassify_to_proxy(element)

    damager.write_custom_sets()
    restamp_guids(model, random.Random(seed * 104729), objects=False)
    return {"seed": seed, "profile": profile, "clean_file": clean_file, "damages": damager.damages}
