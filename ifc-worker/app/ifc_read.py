"""Read an IFC file into the `POST /parse` shape (docs/contracts.md §5)."""

from __future__ import annotations

import re
import shutil
import tempfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import ifcopenshell
import ifcopenshell.ifcopenshell_wrapper as wrapper
import ifcopenshell.util.element as element_util
import ifcopenshell.util.unit as unit_util

from app.errors import WorkerError
from app.reference_files import official_exp_path

SUPPORTED_SCHEMAS = ("IFC2X3", "IFC4", "IFC4X3")
_SCHEMA_LINE = re.compile(rb"FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'", re.IGNORECASE)
_UNSET_PREDEFINED = {"NOTDEFINED", "USERDEFINED"}

# IfcPhysicalSimpleQuantity subtype -> the measure type of its value
QUANTITY_MEASURES = {
    "IfcQuantityLength": "IfcLengthMeasure",
    "IfcQuantityArea": "IfcAreaMeasure",
    "IfcQuantityVolume": "IfcVolumeMeasure",
    "IfcQuantityCount": "IfcCountMeasure",
    "IfcQuantityWeight": "IfcMassMeasure",
    "IfcQuantityTime": "IfcTimeMeasure",
    "IfcQuantityNumber": "IfcNumericMeasure",
}


def schema_family(identifier: str) -> str | None:
    upper = identifier.upper()
    if upper.startswith("IFC4X3"):
        return "IFC4X3"
    if upper.startswith("IFC2X3"):
        return "IFC2X3"
    if upper == "IFC4" or upper.startswith(("IFC4_", "IFC4ADD")):
        return "IFC4"
    return None


def read_schema_identifier(path: str | Path) -> str:
    """The `FILE_SCHEMA` of an IFC file, or `WorkerError` 422 when the file is not a supported IFC."""
    with open(path, "rb") as handle:
        head = handle.read(65536)
    if not head.lstrip().startswith(b"ISO-10303-21"):
        raise WorkerError(422, "INVALID_IFC", "not an IFC STEP file: the header must start with ISO-10303-21")
    found = _SCHEMA_LINE.search(head)
    if not found:
        raise WorkerError(422, "INVALID_IFC", "the header has no FILE_SCHEMA")
    identifier = found.group(1).decode("ascii", "replace")
    if schema_family(identifier) is None:
        raise WorkerError(
            422,
            "UNSUPPORTED_SCHEMA",
            f"schema {identifier} is not supported; use {', '.join(SUPPORTED_SCHEMAS)}",
        )
    return identifier


# schema family -> the identifier IfcOpenShell reads it as
BUILTIN_SCHEMAS = {schema_family(n): n for n in wrapper.schema_names() if schema_family(n)}


def _read_as(path: Path, identifier: str) -> ifcopenshell.file:
    """Open a 4.3 file with an identifier IfcOpenShell does not know, by relabelling a copy of it."""
    target = BUILTIN_SCHEMAS[schema_family(identifier)]
    with tempfile.TemporaryDirectory() as folder:
        copy = Path(folder) / "relabelled.ifc"
        with open(path, "rb") as source, open(copy, "wb") as out:
            head = source.read(65536)
            out.write(_SCHEMA_LINE.sub(f"FILE_SCHEMA(('{target}'".encode(), head, count=1))
            shutil.copyfileobj(source, out)
        return ifcopenshell.open(str(copy))


def open_ifc(path: str | Path) -> ifcopenshell.file:
    """Open an IFC file, or raise `WorkerError` 422 with a reason a person can act on."""
    identifier = read_schema_identifier(path)
    try:
        if identifier.upper() not in wrapper.schema_names() and schema_family(identifier) == "IFC4X3":
            return _read_as(Path(path), identifier)
        return ifcopenshell.open(str(path))
    except Exception as error:  # noqa: BLE001 - IfcOpenShell raises several unrelated types for bad files
        raise WorkerError(422, "INVALID_IFC", f"IfcOpenShell cannot read the file: {error}") from None


def official_identifier(family: str) -> tuple[str, str | None]:
    """The release identifier for a schema family, and a warning when it is not from the release file."""
    if family != "IFC4X3":
        return BUILTIN_SCHEMAS[family], None
    exp = official_exp_path()
    try:
        with open(exp, encoding="utf-8") as handle:
            found = re.search(r"^\s*SCHEMA\s+(\w+)\s*;", handle.read(4096), re.MULTILINE)
    except OSError:
        found = None
    if found:
        return found.group(1), None
    fallback = BUILTIN_SCHEMAS[family]
    return fallback, f"{exp.name} is not downloaded (run make reference); {fallback} is IfcOpenShell's name"


def schema_check(file_schema: str) -> dict[str, Any]:
    family = schema_family(file_schema)
    official, note = official_identifier(family)
    warnings = [note] if note else []
    if file_schema.upper() != official.upper():
        warnings.append(
            f"FILE_SCHEMA {file_schema} is not the release identifier {official}; the file is read as {official}"
        )
    return {
        "file_schema": file_schema,
        "official_identifier": official,
        "supported": True,
        "warnings": warnings,
    }


def header_info(model: ifcopenshell.file, file_name: str | None) -> dict[str, Any]:
    originating = model.header.file_name.originating_system or None
    applications = model.by_type("IfcApplication")
    application = applications[0] if applications else None
    return {
        "schema": schema_family(model.schema_identifier) or model.schema,
        "schema_identifier": model.schema_identifier,
        "originating_system": originating,
        "application": application.ApplicationIdentifier if application else None,
        "authoring_tool": (application.ApplicationFullName if application else None) or originating,
        "file_name": file_name or model.header.file_name.name or None,
    }


def scalar(ifc_value: Any) -> Any:
    """An IfcValue as a JSON scalar."""
    if ifc_value is None:
        return None
    value = ifc_value.wrappedValue if isinstance(ifc_value, ifcopenshell.entity_instance) else ifc_value
    if isinstance(value, tuple | list):
        return "; ".join(str(item) for item in value)
    return value


def _joined(values: Any) -> str | None:
    items = [scalar(value) for value in values or ()]
    return "; ".join(str(item) for item in items if item is not None) or None


def _unit_symbol(prop: ifcopenshell.entity_instance, model: ifcopenshell.file) -> str | None:
    try:
        unit = unit_util.get_property_unit(prop, model, use_cache=True)
    except Exception:  # noqa: BLE001 - a broken unit is reported as unknown, not as a parse failure
        return None
    if unit is None:
        return None
    if unit.is_a("IfcMonetaryUnit"):
        return str(unit.Currency)
    try:
        symbol = unit_util.get_unit_symbol(unit)
    except Exception:  # noqa: BLE001
        symbol = "?"
    return getattr(unit, "Name", None) if "?" in symbol else symbol


def _property_value(prop: ifcopenshell.entity_instance) -> tuple[Any, str | None]:
    if prop.is_a("IfcPropertySingleValue"):
        nominal = prop.NominalValue
        return scalar(nominal), nominal.is_a() if nominal is not None else None
    if prop.is_a("IfcPropertyEnumeratedValue"):
        values = prop.EnumerationValues or ()
        return _joined(values), values[0].is_a() if values else None
    if prop.is_a("IfcPropertyListValue"):
        values = prop.ListValues or ()
        return _joined(values), values[0].is_a() if values else None
    if prop.is_a("IfcPropertyBoundedValue"):
        bounds = [prop.LowerBoundValue, prop.UpperBoundValue]
        first = next((bound for bound in bounds if bound is not None), None)
        return _joined(bounds), first.is_a() if first is not None else None
    return None, None


def read_set(
    definition: ifcopenshell.entity_instance, model: ifcopenshell.file, source: str
) -> list[dict[str, Any]]:
    """The properties of one IfcPropertySet or IfcElementQuantity, flat."""
    rows: list[dict[str, Any]] = []
    if definition.is_a("IfcPropertySet"):
        for prop in definition.HasProperties or ():
            if not prop.is_a("IfcSimpleProperty"):
                continue
            value, value_type = _property_value(prop)
            rows.append(
                {
                    "pset_name": definition.Name,
                    "prop_name": prop.Name,
                    "value": value,
                    "unit": _unit_symbol(prop, model),
                    "value_type": value_type,
                    "source": source,
                    "set_kind": "pset",
                }
            )
    elif definition.is_a("IfcElementQuantity"):
        for quantity in definition.Quantities or ():
            if not quantity.is_a("IfcPhysicalSimpleQuantity"):
                continue
            rows.append(
                {
                    "pset_name": definition.Name,
                    "prop_name": quantity.Name,
                    "value": scalar(quantity[3]),
                    "unit": _unit_symbol(quantity, model),
                    "value_type": QUANTITY_MEASURES.get(quantity.is_a()),
                    "source": source,
                    "set_kind": "qto",
                }
            )
    return rows


def occurrence_sets(element: ifcopenshell.entity_instance) -> Iterator[ifcopenshell.entity_instance]:
    for rel in getattr(element, "IsDefinedBy", None) or ():
        if rel.is_a("IfcRelDefinesByProperties"):
            definition = rel.RelatingPropertyDefinition
            if isinstance(definition, tuple):
                yield from definition
            else:
                yield definition


def type_sets(element_type: ifcopenshell.entity_instance | None) -> Iterator[ifcopenshell.entity_instance]:
    if element_type is not None:
        yield from element_type.HasPropertySets or ()


def predefined_type(
    element: ifcopenshell.entity_instance, element_type: ifcopenshell.entity_instance | None
) -> str | None:
    for owner in (element, element_type):
        value = getattr(owner, "PredefinedType", None) if owner is not None else None
        if value == "USERDEFINED":
            return None
        if value and value not in _UNSET_PREDEFINED:
            return value
    return None


def storey_name(element: ifcopenshell.entity_instance) -> str | None:
    node = element_util.get_container(element) or element_util.get_aggregate(element)
    for _ in range(32):
        if node is None or node.is_a("IfcBuildingStorey"):
            break
        node = element_util.get_aggregate(node) or element_util.get_container(node)
    return node.Name if node is not None and node.is_a("IfcBuildingStorey") else None


def element_record(element: ifcopenshell.entity_instance, model: ifcopenshell.file) -> dict[str, Any]:
    element_type = element_util.get_type(element)
    properties = [row for pset in occurrence_sets(element) for row in read_set(pset, model, "instance")]
    properties += [row for pset in type_sets(element_type) for row in read_set(pset, model, "type")]
    manufacturer = next(
        (
            row["value"]
            for row in properties
            if row["pset_name"] == "Pset_ManufacturerTypeInformation" and row["prop_name"] == "Manufacturer"
        ),
        None,
    )
    return {
        "global_id": element.GlobalId,
        "ifc_class": element.is_a(),
        "predefined_type": predefined_type(element, element_type),
        "object_type": getattr(element, "ObjectType", None),
        "name": element.Name,
        "type_global_id": element_type.GlobalId if element_type else None,
        "type_class": element_type.is_a() if element_type else None,
        "type_name": element_type.Name if element_type else None,
        "storey": storey_name(element),
        "manufacturer": manufacturer,
        "properties": properties,
    }


def parse_file(path: str, file_name: str | None) -> dict[str, Any]:
    model = open_ifc(path)
    elements = [element_record(element, model) for element in model.by_type("IfcElement")]
    header = header_info(model, file_name)
    header["schema_check"] = schema_check(read_schema_identifier(path))
    return {
        "header": header,
        "elements": elements,
        "stats": {
            "element_count": len(elements),
            "type_count": len({e["type_global_id"] for e in elements if e["type_global_id"]}),
            "property_count": sum(len(e["properties"]) for e in elements),
            "proxy_count": sum(1 for e in elements if e["ifc_class"] == "IfcBuildingElementProxy"),
        },
    }
