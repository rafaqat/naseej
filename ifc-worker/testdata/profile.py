"""Profile IFC files (SPEC §10a): one JSON line per file.

CLI: `python -m testdata.profile <file.ifc> [...]`.
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import ifcopenshell
import ifcopenshell.util.element as element_util

from app.errors import WorkerError
from app.ifc_read import header_info, open_ifc, predefined_type

AC_LIKE = re.compile(r"split|air ?con|\ba/?c\b|fan ?coil|\bahu\b|\bvrf\b|unitary", re.IGNORECASE)
TOP = 10


def is_standard(set_name: str) -> bool:
    # BaseQuantities is the quantity set name buildingSMART's implementer agreements give exporters.
    return set_name.startswith(("Pset_", "Qto_")) or set_name == "BaseQuantities"


def _set_props(definition: ifcopenshell.entity_instance) -> list[str]:
    if definition.is_a("IfcPropertySet"):
        return [p.Name for p in definition.HasProperties or ()]
    if definition.is_a("IfcElementQuantity"):
        return [q.Name for q in definition.Quantities or ()]
    return []


def _set_usage(model: ifcopenshell.file) -> Counter:
    """How many objects (occurrences and types) carry each property set entity."""
    usage: Counter = Counter()
    for rel in model.by_type("IfcRelDefinesByProperties"):
        definitions = rel.RelatingPropertyDefinition
        for definition in definitions if isinstance(definitions, tuple) else (definitions,):
            usage[definition] += len(rel.RelatedObjects)
    for element_type in model.by_type("IfcTypeObject"):
        for definition in element_type.HasPropertySets or ():
            usage[definition] += 1
    return usage


def profile_model(model: ifcopenshell.file, file_name: str) -> dict[str, Any]:
    header = header_info(model, file_name)
    elements = model.by_type("IfcElement")
    by_class = Counter(e.is_a() for e in elements)
    ac_like: list[str] = []
    undefined = 0
    for element in elements:
        element_type = element_util.get_type(element)
        if hasattr(element, "PredefinedType") and predefined_type(element, element_type) is None:
            undefined += 1
        names = [
            element.Name,
            getattr(element, "ObjectType", None),
            element_type.Name if element_type else None,
        ]
        if any(name and AC_LIKE.search(name) for name in names):
            ac_like.append(element.Name or element.GlobalId)

    set_counts: Counter = Counter()
    prop_counts: Counter = Counter()
    fire: set[str] = set()
    standard_sets: set[str] = set()
    custom_sets: set[str] = set()
    for definition, carriers in _set_usage(model).items():
        if not definition.is_a("IfcPropertySet") and not definition.is_a("IfcElementQuantity"):
            continue
        name = definition.Name or ""
        props = _set_props(definition)
        fire.update(f"{name}.{p}" for p in props if p and "fire" in p.lower())
        if is_standard(name):
            standard_sets.add(name)
            continue
        custom_sets.add(name)
        set_counts[name] += carriers
        for prop in props:
            prop_counts[f"{name}.{prop}"] += carriers

    return {
        "file": file_name,
        "schema": header["schema"],
        "schema_identifier": header["schema_identifier"],
        "originating_system": header["originating_system"],
        "application": header["application"],
        "authoring_tool": header["authoring_tool"],
        "element_count": len(elements),
        "elements_by_class": dict(by_class.most_common()),
        "proxies": by_class.get("IfcBuildingElementProxy", 0),
        "doors": sum(n for cls, n in by_class.items() if cls in ("IfcDoor", "IfcDoorStandardCase")),
        "hvac_elements": sum(1 for e in elements if e.is_a("IfcDistributionFlowElement")),
        "ac_like_names": ac_like[:TOP],
        "ac_like_count": len(ac_like),
        "undefined_predefined_type": undefined,
        "standard_set_count": len(standard_sets),
        "custom_set_count": len(custom_sets),
        "custom_property_count": len(prop_counts),
        "top_custom_sets": [name for name, _ in set_counts.most_common(TOP)],
        "top_custom_properties": [name for name, _ in prop_counts.most_common(TOP)],
        "fire_properties": sorted(fire)[:20],
    }


def profile_file(path: str) -> dict[str, Any]:
    return profile_model(open_ifc(path), Path(path).name)


def main(paths: list[str]) -> int:
    failed = 0
    for path in paths:
        try:
            record = profile_file(path)
        except WorkerError as error:
            failed += 1
            record = {"file": Path(path).name, "error": f"{error.code}: {error.message}"}
        print(json.dumps(record, ensure_ascii=False))
    return 1 if failed else 0


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("usage: python -m testdata.profile <file.ifc> [...]")
    sys.exit(main(sys.argv[1:]))
