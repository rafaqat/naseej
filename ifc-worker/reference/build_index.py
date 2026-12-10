"""Build the reference index (SPEC §7b, docs/contracts.md §2).

Writes `data/reference/pset_index.json` and `entities.json` from IfcOpenShell's bundled IFC4X3 templates
and schema, then cross-checks every property set against the official `annex-a-psd.zip` from
buildingSMART/Standards-builds and fails on any difference.

Run from `ifc-worker/`: `uv run python -m reference.build_index [--skip-crosscheck]`.
"""

from __future__ import annotations

import argparse
import datetime
import io
import json
import os
import re
import subprocess
import sys
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

import ifcopenshell
import ifcopenshell.ifcopenshell_wrapper as wrapper
import ifcopenshell.util.doc as doc_util
import ifcopenshell.util.pset as pset_util
import ifcopenshell.util.type as type_util

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "reference"
CACHE = OUT / "cache"
SCHEMA = "IFC4X3_ADD2"
ANNEX_PATH = "IFC/RELEASE/IFC4_3/HTML/annex-a-psd.zip"
LEXICAL = "https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/{}.htm"
BSDD_CLASS = "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/{}"

PROPERTY_KINDS = {
    "P_SINGLEVALUE": "single",
    "P_ENUMERATEDVALUE": "enumerated",
    "P_BOUNDEDVALUE": "bounded",
    "P_LISTVALUE": "list",
    "P_TABLEVALUE": "table",
    "P_REFERENCEVALUE": "reference",
}

QUANTITY_MEASURES = {
    "Q_LENGTH": "IfcLengthMeasure",
    "Q_AREA": "IfcAreaMeasure",
    "Q_VOLUME": "IfcVolumeMeasure",
    "Q_COUNT": "IfcCountMeasure",
    "Q_WEIGHT": "IfcMassMeasure",
    "Q_TIME": "IfcTimeMeasure",
    "Q_NUMBER": "IfcNumericMeasure",
}

# measure type -> (unit_kind, SI symbol)
MEASURE_UNITS: dict[str, tuple[str, str]] = {
    "IfcLengthMeasure": ("length", "m"),
    "IfcPositiveLengthMeasure": ("length", "m"),
    "IfcNonNegativeLengthMeasure": ("length", "m"),
    "IfcAreaMeasure": ("area", "m2"),
    "IfcVolumeMeasure": ("volume", "m3"),
    "IfcMassMeasure": ("mass", "kg"),
    "IfcTimeMeasure": ("time", "s"),
    "IfcThermodynamicTemperatureMeasure": ("temperature", "K"),
    "IfcPowerMeasure": ("power", "W"),
    "IfcPressureMeasure": ("pressure", "Pa"),
    "IfcVolumetricFlowRateMeasure": ("volumetricflowrate", "m3/s"),
    "IfcMassFlowRateMeasure": ("massflowrate", "kg/s"),
    "IfcEnergyMeasure": ("energy", "J"),
    "IfcForceMeasure": ("force", "N"),
    "IfcFrequencyMeasure": ("frequency", "Hz"),
    "IfcElectricCurrentMeasure": ("electriccurrent", "A"),
    "IfcElectricVoltageMeasure": ("electricvoltage", "V"),
    "IfcElectricResistanceMeasure": ("electricresistance", "ohm"),
    "IfcPlaneAngleMeasure": ("planeangle", "rad"),
    "IfcPositivePlaneAngleMeasure": ("planeangle", "rad"),
    "IfcLinearVelocityMeasure": ("linearvelocity", "m/s"),
    "IfcMassDensityMeasure": ("massdensity", "kg/m3"),
    "IfcThermalTransmittanceMeasure": ("thermaltransmittance", "W/(m2.K)"),
    "IfcThermalConductivityMeasure": ("thermalconductivity", "W/(m.K)"),
    "IfcThermalResistanceMeasure": ("thermalresistance", "m2.K/W"),
    "IfcHeatFluxDensityMeasure": ("heatfluxdensity", "W/m2"),
    "IfcLuminousFluxMeasure": ("luminousflux", "lm"),
    "IfcLuminousIntensityMeasure": ("luminousintensity", "cd"),
    "IfcIlluminanceMeasure": ("illuminance", "lx"),
    "IfcSoundPressureLevelMeasure": ("soundpressurelevel", "dB"),
    "IfcSoundPowerLevelMeasure": ("soundpowerlevel", "dB"),
    "IfcSpecificHeatCapacityMeasure": ("specificheatcapacity", "J/(kg.K)"),
    "IfcLinearForceMeasure": ("linearforce", "N/m"),
    "IfcPlanarForceMeasure": ("planarforce", "Pa"),
    "IfcMomentOfInertiaMeasure": ("momentofinertia", "m4"),
    "IfcModulusOfElasticityMeasure": ("modulusofelasticity", "Pa"),
    "IfcElectricCapacitanceMeasure": ("electriccapacitance", "F"),
    "IfcInductanceMeasure": ("inductance", "H"),
    "IfcIonConcentrationMeasure": ("ionconcentration", "mol/m3"),
    "IfcMolecularWeightMeasure": ("molecularweight", "kg/mol"),
    "IfcRotationalFrequencyMeasure": ("rotationalfrequency", "Hz"),
    "IfcAngularVelocityMeasure": ("angularvelocity", "rad/s"),
    "IfcTorqueMeasure": ("torque", "N.m"),
    "IfcWarpingConstantMeasure": ("warpingconstant", "m6"),
}


def unit_of(value_type: str | None) -> tuple[str | None, str | None]:
    return MEASURE_UNITS.get(value_type or "", (None, None))


def applicability(text: str) -> list[dict[str, str | None]]:
    items = []
    for raw in (text or "").split(","):
        item = raw.strip()
        if not item:
            continue
        ifc_class, _, predefined = item.partition("/")
        items.append({"ifc_class": ifc_class, "predefined_type": predefined or None})
    return items


def pset_records() -> list[dict[str, Any]]:
    """One record per (property set, property), never per property name."""
    template_file = pset_util.get_template("IFC4X3").templates[0]
    records = []
    for pset in sorted(template_file.by_type("IfcPropertySetTemplate"), key=lambda t: t.Name):
        set_kind = "qto" if (pset.TemplateType or "").startswith("QTO") else "pset"
        applicable = applicability(pset.ApplicableEntity)
        for prop in pset.HasPropertyTemplates or ():
            if prop.TemplateType in QUANTITY_MEASURES:
                kind, value_type = "single", QUANTITY_MEASURES[prop.TemplateType]
            else:
                kind, value_type = PROPERTY_KINDS[prop.TemplateType], prop.PrimaryMeasureType
            allowed = None
            if kind == "enumerated" and prop.Enumerators is not None:
                allowed = [v.wrappedValue for v in prop.Enumerators.EnumerationValues]
            unit_kind, si_unit = (
                unit_of(value_type) if kind in ("single", "bounded", "list") else (None, None)
            )
            records.append(
                {
                    "uri": f"ifc4x3:{pset.Name}.{prop.Name}",
                    "pset_name": pset.Name,
                    "prop_name": prop.Name,
                    "set_kind": set_kind,
                    "value_type": value_type,
                    "property_kind": kind,
                    "unit_kind": unit_kind,
                    "si_unit": si_unit,
                    "allowed_values": allowed,
                    "applicable": applicable,
                    "definition": prop.Description,
                    "doc_url": LEXICAL.format(prop.Name),
                    "set_doc_url": LEXICAL.format(pset.Name),
                    "bsdd_uri": None,
                }
            )
    return records


def _simple_attribute_type(attribute: Any) -> str | None:
    """The named type of an attribute whose value is a measure, label, boolean or enumeration."""
    kind = attribute.type_of_attribute()
    if not isinstance(kind, wrapper.named_type):
        return None
    declared = kind.declared_type()
    if isinstance(declared, wrapper.enumeration_type):
        return declared.name()
    if not isinstance(declared, wrapper.type_declaration):
        return None
    inner = declared.declared_type()
    while isinstance(inner, wrapper.named_type):
        inner = (
            inner.declared_type().declared_type()
            if isinstance(inner.declared_type(), wrapper.type_declaration)
            else None
        )
    return declared.name() if isinstance(inner, wrapper.simple_type) else None


def _subtypes(declaration: Any) -> list[Any]:
    found = [declaration]
    for child in declaration.subtypes():
        found += _subtypes(child)
    return found


def _paired_type(name: str) -> str | None:
    candidates = list(type_util.get_applicable_types(name, "IFC4X3") or [])
    if f"{name}Type" in candidates:
        return f"{name}Type"
    return candidates[0] if len(candidates) == 1 else None


def entity_record(declaration: Any, type_class: str | None) -> dict[str, Any]:
    name = declaration.name()
    supertypes = []
    parent = declaration.supertype()
    while parent is not None:
        supertypes.append(parent.name())
        parent = parent.supertype()
    predefined: list[str] = []
    for attribute in declaration.all_attributes():
        if attribute.name() == "PredefinedType":
            declared = attribute.type_of_attribute().declared_type()
            if isinstance(declared, wrapper.enumeration_type):
                predefined = list(declared.enumeration_items())
    attributes = []
    for attribute in declaration.attributes():
        attr_type = _simple_attribute_type(attribute)
        if attr_type is None:
            continue
        attributes.append(
            {
                "uri": f"ifc4x3:{name}.{attribute.name()}",
                "name": attribute.name(),
                "type": attr_type,
                "unit_kind": unit_of(attr_type)[0],
                "optional": attribute.optional(),
            }
        )
    documentation = doc_util.get_entity_doc("IFC4X3", name) or {}
    return {
        "uri": f"ifc4x3:{name}",
        "name": name,
        "abstract": declaration.is_abstract(),
        "supertypes": supertypes,
        "type_class": type_class,
        "predefined_types": predefined,
        "attributes": attributes,
        "definition": documentation.get("description"),
        "doc_url": LEXICAL.format(name),
        "bsdd_uri": BSDD_CLASS.format(name),
    }


def entity_records() -> list[dict[str, Any]]:
    schema = wrapper.schema_by_name(SCHEMA)
    elements = _subtypes(schema.declaration_by_name("IfcElement"))
    types = _subtypes(schema.declaration_by_name("IfcElementType"))
    records = [entity_record(d, _paired_type(d.name())) for d in elements]
    records += [entity_record(d, None) for d in types]
    return sorted(records, key=lambda r: r["name"])


# Cross-check ----------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Source:
    repo_url: str
    ref: str

    @property
    def owner_repo(self) -> str:
        found = re.search(r"github\.com[/:]([^/]+/[^/.]+)", self.repo_url)
        if not found:
            raise SystemExit(
                f"[reference] REFERENCE_REPO_URL must be a GitHub repository, got {self.repo_url}"
            )
        return found.group(1)


def resolve_commit(source: Source) -> str:
    output = subprocess.run(
        ["git", "ls-remote", source.repo_url, source.ref],
        capture_output=True,
        text=True,
        timeout=60,
        check=True,
    ).stdout.split()
    if not output:
        raise RuntimeError(f"ref {source.ref} not found in {source.repo_url}")
    return output[0]


def fetch_annex(source: Source) -> tuple[bytes, str]:
    commit = resolve_commit(source)
    cached = CACHE / f"annex-a-psd-{commit}.zip"
    if cached.exists():
        return cached.read_bytes(), commit
    url = f"https://raw.githubusercontent.com/{source.owner_repo}/{commit}/{ANNEX_PATH}"
    with urllib.request.urlopen(url, timeout=120) as response:
        data = response.read()
    CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_bytes(data)
    return data, commit


_PSD_KINDS = {
    "TypePropertySingleValue": "single",
    "TypePropertyEnumeratedValue": "enumerated",
    "TypePropertyBoundedValue": "bounded",
    "TypePropertyListValue": "list",
    "TypePropertyTableValue": "table",
    "TypePropertyReferenceValue": "reference",
}


def _psd_property(node: ElementTree.Element) -> tuple[str, Any]:
    holder = node.find("PropertyType")
    shape = next(iter(holder)) if holder is not None and len(holder) else None
    if shape is None:
        return "unknown", None
    kind = _PSD_KINDS.get(shape.tag, shape.tag)
    if kind == "enumerated":
        return kind, sorted(item.text or "" for item in shape.iter("EnumItem"))
    if kind == "reference":
        return kind, shape.get("reftype")
    if kind == "table":
        defining = shape.find("DefiningValue/DataType")
        defined = shape.find("DefinedValue/DataType")
        return kind, (getattr(defining, "attrib", {}).get("type"), getattr(defined, "attrib", {}).get("type"))
    data_type = next(shape.iter("DataType"), None)
    return kind, data_type.get("type") if data_type is not None else None


def annex_sets(data: bytes) -> dict[str, dict[str, Any]]:
    sets = {}
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for member in archive.namelist():
            if not member.endswith(".xml"):
                continue
            root = ElementTree.fromstring(archive.read(member))
            name = root.findtext("Name")
            props: dict[str, Any] = {}
            for node in root.iter("PropertyDef"):
                props[node.findtext("Name")] = _psd_property(node)
            for node in root.iter("QtoDef"):
                props[node.findtext("Name")] = (
                    "single",
                    QUANTITY_MEASURES.get(node.findtext("QtoType") or ""),
                )
            applicable = root.findtext("ApplicableTypeValue") or ",".join(
                c.text or "" for c in root.iter("ClassName")
            )
            sets[name] = {
                "applicable": sorted(a.strip() for a in applicable.split(",") if a.strip()),
                "props": props,
            }
    return sets


def template_sets() -> dict[str, dict[str, Any]]:
    template_file = pset_util.get_template("IFC4X3").templates[0]
    sets = {}
    for pset in template_file.by_type("IfcPropertySetTemplate"):
        props: dict[str, Any] = {}
        for prop in pset.HasPropertyTemplates or ():
            if prop.TemplateType in QUANTITY_MEASURES:
                props[prop.Name] = ("single", QUANTITY_MEASURES[prop.TemplateType])
                continue
            kind = PROPERTY_KINDS[prop.TemplateType]
            if kind == "enumerated":
                values = prop.Enumerators.EnumerationValues if prop.Enumerators else ()
                props[prop.Name] = (kind, sorted(v.wrappedValue for v in values))
            elif kind == "table":
                props[prop.Name] = (kind, (prop.PrimaryMeasureType, prop.SecondaryMeasureType))
            else:
                props[prop.Name] = (kind, prop.PrimaryMeasureType)
        applicable = sorted(a.strip() for a in (pset.ApplicableEntity or "").split(",") if a.strip())
        sets[pset.Name] = {"applicable": applicable, "props": props}
    return sets


def differences(ours: dict[str, dict[str, Any]], official: dict[str, dict[str, Any]]) -> list[str]:
    found = [f"set only in IfcOpenShell: {n}" for n in sorted(ours.keys() - official.keys())]
    found += [f"set only in annex-a-psd: {n}" for n in sorted(official.keys() - ours.keys())]
    for name in sorted(ours.keys() & official.keys()):
        mine, theirs = ours[name], official[name]
        if mine["applicable"] != theirs["applicable"]:
            found.append(f"{name}: applicability {mine['applicable']} != {theirs['applicable']}")
        for prop in sorted(mine["props"].keys() | theirs["props"].keys()):
            a, b = mine["props"].get(prop), theirs["props"].get(prop)
            if a != b:
                found.append(f"{name}.{prop}: IfcOpenShell {a} != annex-a-psd {b}")
    return found


def crosscheck(source: Source) -> str:
    try:
        data, commit = fetch_annex(source)
    except Exception as error:  # noqa: BLE001 - any network failure ends the same way
        raise SystemExit(
            f"[reference] cannot fetch {ANNEX_PATH} from {source.repo_url}@{source.ref}: {error}\n"
            "[reference] rerun with --skip-crosscheck to build the index without the cross-check"
        ) from None
    found = differences(template_sets(), annex_sets(data))
    if found:
        listing = "\n".join(f"  {line}" for line in found[:50])
        more = f"\n  … and {len(found) - 50} more" if len(found) > 50 else ""
        raise SystemExit(
            f"[reference] cross-check FAILED: {len(found)} differences between IfcOpenShell's "
            f"IFC4X3 templates and annex-a-psd.zip at {commit}:\n{listing}{more}"
        )
    print(f"[reference] cross-check passed: annex-a-psd.zip at {commit} matches IfcOpenShell's templates")
    return commit


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--skip-crosscheck", action="store_true", help="build without the network cross-check"
    )
    args = parser.parse_args(argv)
    source = Source(
        os.environ.get("REFERENCE_REPO_URL", "https://github.com/buildingSMART/Standards-builds.git"),
        os.environ.get("REFERENCE_REPO_REF", "main"),
    )
    commit = "skipped" if args.skip_crosscheck else crosscheck(source)

    records = pset_records()
    entities = entity_records()
    generated_at = (
        datetime.datetime.now(datetime.UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    )
    OUT.mkdir(parents=True, exist_ok=True)
    write_json(
        OUT / "pset_index.json",
        {
            "generated_at": generated_at,
            "ifcopenshell_version": ifcopenshell.version,
            "schema": SCHEMA,
            "records": records,
        },
    )
    write_json(OUT / "entities.json", {"schema": SCHEMA, "entities": entities})
    (OUT / "REFERENCE_VERSION").write_text(
        f"ifcopenshell={ifcopenshell.version}\nschema={SCHEMA}\nstandards_builds_commit={commit}\n"
        f"record_count={len(records)}\nentity_count={len(entities)}\n",
        encoding="utf-8",
    )
    print(f"[reference] wrote {len(records)} property records and {len(entities)} entities to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1:])
