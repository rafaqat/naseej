"""Build the reference index (SPEC §7b, docs/contracts.md §2 and §7a).

Writes `data/reference/pset_index.json` and `entities.json` from IfcOpenShell's bundled IFC4X3 templates
and schema, cross-checks every property set against the official `annex-a-psd.zip` from
buildingSMART/Standards-builds and fails on any difference. Then it adds what IFC4.x-development and bSDD
know: longer definitions, the ObjectTyping pairing, UML-only concepts, a change report, checked bSDD URIs,
and embeddings of every definition. Each of those network steps has a `--skip-…` flag and, when the
network fails, warns and builds without it.

Run from `ifc-worker/`: `uv run python -m reference.build_index [--offline] [--skip-…]`.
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
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

import ifcopenshell
import ifcopenshell.ifcopenshell_wrapper as wrapper
import ifcopenshell.util.doc as doc_util
import ifcopenshell.util.pset as pset_util

from app.reference_files import OFFICIAL_SCHEMA, official_exp_path
from reference import bsdd, ifc4x_dev

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "reference"
CACHE = OUT / "cache"
SCHEMA = OFFICIAL_SCHEMA
ANNEX_PATH = "IFC/RELEASE/IFC4_3/HTML/annex-a-psd.zip"
EXP_PATH = "IFC/RELEASE/IFC4_3/HTML/IFC4X3_ADD2.exp"
LEXICAL = "https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/{}.htm"
UML_NOTE = "ifc4x-development-uml"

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


def pick_definition(ours: str | None, theirs: str | None) -> tuple[str | None, str]:
    """IFC4.x-development's text when it is longer than IfcOpenShell's (SPEC §7d)."""
    if theirs and len(theirs) > len(ours or ""):
        return theirs, "ifc4x-development"
    return ours, "ifcopenshell"


def pset_records(definitions: dict[str, str] | None = None) -> list[dict[str, Any]]:
    """One record per (property set, property), never per property name."""
    definitions = definitions or {}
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
            definition, definition_source = pick_definition(prop.Description, definitions.get(prop.Name))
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
                    "definition": definition,
                    "definition_source": definition_source,
                    "doc_url": LEXICAL.format(prop.Name),
                    "set_doc_url": LEXICAL.format(pset.Name),
                    "bsdd_uri": None,
                }
            )
    return records


def template_names() -> dict[str, set[str]]:
    template_file = pset_util.get_template("IFC4X3").templates[0]
    return {
        t.Name: {p.Name for p in t.HasPropertyTemplates or ()}
        for t in template_file.by_type("IfcPropertySetTemplate")
    }


def uml_records(
    pairs: list[tuple[ifc4x_dev.UmlSet, str]], definitions: dict[str, str]
) -> list[dict[str, Any]]:
    """Records for concepts only IFC4.x-development's UML has (SPEC §7b step 4)."""
    records = []
    for uml_set, prop in pairs:
        kind, value_type, allowed = uml_set.props[prop]
        unit_kind, si_unit = unit_of(value_type) if kind == "single" else (None, None)
        records.append(
            {
                "uri": f"ifc4x3:{uml_set.name}.{prop}",
                "pset_name": uml_set.name,
                "prop_name": prop,
                "set_kind": uml_set.set_kind,
                "value_type": value_type,
                "property_kind": kind,
                "unit_kind": unit_kind,
                "si_unit": si_unit,
                "allowed_values": allowed,
                "applicable": uml_set.applicable,
                "definition": definitions.get(prop),
                "definition_source": "ifc4x-development",
                "doc_url": LEXICAL.format(prop),
                "set_doc_url": LEXICAL.format(uml_set.name),
                "bsdd_uri": None,
                "source_note": UML_NOTE,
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


def paired_type(name: str, declared: set[str], typing: dict[str, str] | None) -> tuple[str | None, str]:
    """The type class of an occurrence class: ObjectTyping.csv when available, else `<Name>Type`."""
    if typing is not None and name in typing:
        return typing[name], "object_typing_csv"
    return (f"{name}Type" if f"{name}Type" in declared else None), "naming_rule"


def entity_record(declaration: Any, type_class: str | None, type_class_source: str) -> dict[str, Any]:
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
        "type_class_source": type_class_source,
        "predefined_types": predefined,
        "attributes": attributes,
        "definition": documentation.get("description"),
        "doc_url": LEXICAL.format(name),
        "bsdd_uri": None,
    }


def entity_records(typing: dict[str, str] | None = None) -> list[dict[str, Any]]:
    schema = wrapper.schema_by_name(SCHEMA)
    elements = _subtypes(schema.declaration_by_name("IfcElement"))
    types = _subtypes(schema.declaration_by_name("IfcElementType"))
    declared = {d.name() for d in elements + types}
    records = [entity_record(d, *paired_type(d.name(), declared, typing)) for d in elements]
    records += [entity_record(d, None, "naming_rule") for d in types]
    return sorted(records, key=lambda r: r["name"])


def apply_bsdd(
    records: list[dict[str, Any]],
    entities: list[dict[str, Any]],
    classes: dict[str, str],
    props: dict[str, str],
) -> tuple[int, int]:
    """Set `bsdd_uri` where bSDD knows the concept; return (confirmed, rejected) distinct names."""
    for record in records:
        record["bsdd_uri"] = props.get(record["prop_name"])
    for entity in entities:
        entity["bsdd_uri"] = classes.get(entity["name"])
    prop_names = {r["prop_name"] for r in records}
    class_names = {e["name"] for e in entities}
    confirmed = len(prop_names & props.keys()) + len(class_names & classes.keys())
    return confirmed, len(prop_names) + len(class_names) - confirmed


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


def warn(step: str, error: BaseException, flag: str) -> None:
    print(
        f"[reference] WARNING: {step} failed: {str(error).strip()[:300]}\n"
        f"[reference] building without it; pass {flag} to skip this step on purpose",
        file=sys.stderr,
    )


def read_version() -> dict[str, str]:
    path = OUT / "REFERENCE_VERSION"
    if not path.exists():
        return {}
    pairs = (line.partition("=") for line in path.read_text(encoding="utf-8").splitlines())
    return {key: value for key, _, value in pairs if value}


def fetch_exp(source: Source) -> str:
    commit = resolve_commit(source)
    url = f"https://raw.githubusercontent.com/{source.owner_repo}/{commit}/{EXP_PATH}"
    with urllib.request.urlopen(url, timeout=120) as response:
        data = response.read()
    if not re.match(rb"\s*SCHEMA\s+IFC4X3_ADD2\s*;", data):
        raise RuntimeError(f"{EXP_PATH} at {commit} does not start with SCHEMA IFC4X3_ADD2")
    target = official_exp_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return commit


@dataclass
class Development:
    """What IFC4.x-development adds to the index; empty when the step is skipped or fails."""

    commit: str | None = None
    definitions: dict[str, str] = field(default_factory=dict)
    typing: dict[str, str] | None = None
    uml: list[tuple[ifc4x_dev.UmlSet, str]] = field(default_factory=list)
    changes: dict[str, Any] | None = None


def read_development(pinned: str | None) -> Development:
    checkout = ifc4x_dev.fetch(
        CACHE / "IFC4.x-development",
        os.environ.get("IFC4X_DEV_REPO_URL", ifc4x_dev.REPO_URL),
        pinned,
        os.environ.get("IFC4X_DEV_LATEST_REF", "HEAD"),
    )
    typing_csv = checkout.path / ifc4x_dev.OBJECT_TYPING
    development = Development(
        commit=checkout.pinned,
        definitions=ifc4x_dev.definitions(checkout.path),
        typing=ifc4x_dev.object_typing(typing_csv.read_text(encoding="utf-8"))
        if typing_csv.exists()
        else None,
        uml=ifc4x_dev.uml_only(ifc4x_dev.read_uml(checkout.path), template_names()),
    )
    try:
        development.changes = ifc4x_dev.changes(checkout)
    except Exception as error:  # noqa: BLE001 - a failed change report must not lose the definitions
        warn("the IFC4.x-development change report", error, "--skip-ifc4x-dev")
    return development


def embedding_texts(records: list[dict[str, Any]], entities: list[dict[str, Any]]) -> dict[str, str]:
    """Concept URI -> the text to embed, for every concept with a definition."""
    texts = {
        r["uri"]: f"{r['prop_name']} ({r['pset_name']}): {r['definition']}"
        for r in records
        if r["definition"]
    }
    texts |= {e["uri"]: f"{e['name']}: {e['definition']}" for e in entities if e["definition"]}
    return texts


def write_embeddings(texts: dict[str, str]) -> int:
    from app.embed import DIM, MODEL, embed_texts

    unique = sorted(set(texts.values()))
    vectors = dict(zip(unique, embed_texts(unique, batch_size=128), strict=True))
    payload = {"model": MODEL, "dim": DIM, "vectors": {uri: vectors[text] for uri, text in texts.items()}}
    (OUT / "embeddings.json").write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    return len(texts)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--skip-crosscheck", action="store_true", help="build without the annex-a-psd cross-check"
    )
    parser.add_argument("--skip-exp", action="store_true", help="do not download IFC4X3_ADD2.exp")
    parser.add_argument("--skip-ifc4x-dev", action="store_true", help="do not read IFC4.x-development")
    parser.add_argument("--skip-bsdd", action="store_true", help="leave every bsdd_uri null")
    parser.add_argument("--skip-embeddings", action="store_true", help="do not write embeddings.json")
    parser.add_argument("--offline", action="store_true", help="all of the --skip flags above")
    parser.add_argument(
        "--update-ifc4x", action="store_true", help="pin IFC4.x-development to its latest commit"
    )
    args = parser.parse_args(argv)
    if args.offline:
        for flag in ("skip_crosscheck", "skip_exp", "skip_ifc4x_dev", "skip_bsdd", "skip_embeddings"):
            setattr(args, flag, True)
    source = Source(
        os.environ.get("REFERENCE_REPO_URL", "https://github.com/buildingSMART/Standards-builds.git"),
        os.environ.get("REFERENCE_REPO_REF", "main"),
    )
    commit = "skipped" if args.skip_crosscheck else crosscheck(source)
    if not args.skip_exp:
        try:
            print(f"[reference] {official_exp_path().name} from Standards-builds at {fetch_exp(source)}")
        except Exception as error:  # noqa: BLE001 - every network failure degrades the same way
            warn(f"downloading {EXP_PATH}", error, "--skip-exp")

    version = read_version()
    pinned = version.get("ifc4x_development_commit", "")
    pinned = None if args.update_ifc4x or not re.fullmatch(r"[0-9a-f]{40}", pinned) else pinned
    development = Development()
    if not args.skip_ifc4x_dev:
        try:
            development = read_development(pinned)
        except Exception as error:  # noqa: BLE001 - every network failure degrades the same way
            warn("reading IFC4.x-development", error, "--skip-ifc4x-dev")

    records = pset_records(development.definitions) + uml_records(development.uml, development.definitions)
    entities = entity_records(development.typing)
    from_dev = sum(1 for r in records if r["definition_source"] == "ifc4x-development")
    print(
        f"[reference] IFC4.x-development {development.commit or 'not read'}: {from_dev} definitions, "
        f"{len(development.uml)} UML-only concepts, type pairing from "
        f"{'ObjectTyping.csv' if development.typing is not None else 'the naming rule'}"
    )

    if not args.skip_bsdd:
        try:
            classes = bsdd.dictionary_codes("Classes", CACHE)
            props = bsdd.dictionary_codes("Properties", CACHE)
            confirmed, rejected = apply_bsdd(records, entities, classes, props)
            print(f"[reference] bSDD IFC 4.3: {confirmed} names confirmed, {rejected} not in the dictionary")
        except Exception as error:  # noqa: BLE001 - every network failure degrades the same way
            warn("checking concepts against bSDD", error, "--skip-bsdd")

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
    changes_path = OUT / "changes.json"
    if development.changes is not None:
        write_json(changes_path, development.changes)
        found = development.changes
        print(
            f"[reference] changes {found['pinned'][:10]}..{found['latest'][:10]}: {found['commits']} commits, "
            f"{len(found['added'])} added, {len(found['removed'])} removed, {len(found['changed'])} changed"
        )
    else:
        changes_path.unlink(missing_ok=True)

    embeddings_path = OUT / "embeddings.json"
    embeddings_path.unlink(missing_ok=True)
    if not args.skip_embeddings:
        try:
            print(f"[reference] embedded {write_embeddings(embedding_texts(records, entities))} definitions")
        except Exception as error:  # noqa: BLE001 - a missing model degrades like a network failure
            warn("embedding definitions", error, "--skip-embeddings")

    dev_commit = development.commit or version.get("ifc4x_development_commit", "skipped")
    (OUT / "REFERENCE_VERSION").write_text(
        f"ifcopenshell={ifcopenshell.version}\nschema={SCHEMA}\nstandards_builds_commit={commit}\n"
        f"ifc4x_development_commit={dev_commit}\n"
        f"record_count={len(records)}\nentity_count={len(entities)}\n",
        encoding="utf-8",
    )
    print(f"[reference] wrote {len(records)} property records and {len(entities)} entities to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1:])
