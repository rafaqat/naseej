"""Check an IDS file (`POST /ids/check`) and build one from a structured draft (`POST /ids/build`).

docs/contracts.md §7b. Both validate against IDS 1.0 `ids.xsd` through ifctester. The builder checks every
entity, property set, property and attribute name against IfcOpenShell's schema and property set templates
for the draft's IFC version, so a drafted rule can never name something the standard does not have.
"""

from __future__ import annotations

from pathlib import Path
from typing import Annotated, Any, Literal

import ifcopenshell.ifcopenshell_wrapper as wrapper
import ifcopenshell.util.pset as pset_util
from ifctester import ids
from ifctester.facet import Facet, Restriction
from pydantic import BaseModel, Field
from xmlschema import XMLResourceError

from app.errors import WorkerError
from app.safe_xml import require_safe_xml

IfcVersion = Literal["IFC2X3", "IFC4", "IFC4X3_ADD2"]
Cardinality = Literal["required", "optional", "prohibited"]
Value = str | int | float | bool | None
EXTENSION_PREFIX = "CPset_"
MAX_ERRORS = 50


class Applicability(BaseModel):
    entity: str
    predefined_type: str | None = None


class PropertyRequirement(BaseModel):
    facet: Literal["property"]
    pset_name: str
    prop_name: str
    value_type: str | None = None
    cardinality: Cardinality = "required"
    value: Value = None


class AttributeRequirement(BaseModel):
    facet: Literal["attribute"]
    name: str
    cardinality: Cardinality = "required"
    value: Value = None


class EntityRequirement(BaseModel):
    facet: Literal["entity"]
    name: str
    predefined_type: str | None = None
    cardinality: Literal["required"] = "required"


class ClassificationRequirement(BaseModel):
    facet: Literal["classification"]
    system: str | None = None
    value: Value = None
    cardinality: Cardinality = "required"


Requirement = Annotated[
    PropertyRequirement | AttributeRequirement | EntityRequirement | ClassificationRequirement,
    Field(discriminator="facet"),
]


class DraftSpecification(BaseModel):
    name: str = Field(min_length=1)
    description: str | None = None
    applicability: Applicability
    requirements: list[Requirement] = Field(default_factory=list)


class IdsDraft(BaseModel):
    title: str = Field(min_length=1)
    ifc_version: IfcVersion
    specifications: list[DraftSpecification] = Field(min_length=1)


# Checking an IDS file -------------------------------------------------------------------------------


def xsd_errors(source: str) -> list[str]:
    """IDS 1.0 schema errors for a file path or an XML string; a file that is not XML is one error."""
    errors = []
    try:
        for error in ids.get_schema().iter_errors(source):
            errors.append(f"{error.path}: {error.reason}")
            if len(errors) == MAX_ERRORS:
                break
    except XMLResourceError as error:
        return [f"not XML: {error}"]
    return errors


def _declared_name(name: Any, versions: list[str]) -> str:
    """`IFCDOOR` as `IfcDoor`, using the first schema that declares it; other text unchanged."""
    if not isinstance(name, str):
        return show(name)
    for version in versions:
        try:
            return wrapper.schema_by_name(version).declaration_by_name(name).name()
        except (RuntimeError, ValueError):
            continue
    return name


def show(value: Any) -> str:
    if isinstance(value, Restriction):
        options = value.options
        if "pattern" in options:
            patterns = options["pattern"]
            return "matches " + (" or ".join(patterns) if isinstance(patterns, list) else str(patterns))
        if "enumeration" in options:
            return "one of " + ", ".join(str(v) for v in options["enumeration"])
        return " and ".join(f"{key} {item}" for key, item in options.items())
    return str(value)


def describe(facet: Facet, versions: list[str], with_cardinality: bool) -> str:
    """One facet as a short line, for example `Pset_DoorCommon.FireRating (IfcLabel) required`."""
    if isinstance(facet, ids.Entity):
        text = _declared_name(facet.name, versions)
        return f"{text}/{show(facet.predefinedType)}" if facet.predefinedType else text
    if isinstance(facet, ids.Property):
        text = f"{show(facet.propertySet)}.{show(facet.baseName)}"
        if facet.dataType:
            text += f" ({_declared_name(facet.dataType, versions)})"
    elif isinstance(facet, ids.Attribute):
        text = show(facet.name)
    elif isinstance(facet, ids.Classification):
        text = " ".join(["classification", *(show(v) for v in (facet.system,) if v is not None)])
    elif isinstance(facet, ids.PartOf):
        text = f"part of {_declared_name(facet.name, versions)}"
    else:
        text = type(facet).__name__.lower()
    value = getattr(facet, "value", None)
    if value is not None:
        text += f" {show(value)}" if isinstance(value, Restriction) else f" = {show(value)}"
    return f"{text} {facet.cardinality}" if with_cardinality else text


def check_ids(path: str) -> dict[str, Any]:
    require_safe_xml(Path(path))
    errors = xsd_errors(path)
    if errors:
        return {"valid": False, "errors": errors, "ifc_versions": [], "specifications": []}
    document = ids.open(path)
    versions: list[str] = []
    specifications = []
    for spec in document.specifications:
        spec_versions = spec.ifcVersion if isinstance(spec.ifcVersion, list) else [spec.ifcVersion]
        versions += [v for v in spec_versions if v not in versions]
        specifications.append(
            {
                "name": spec.name,
                "applicability": " and ".join(
                    describe(f, spec_versions, with_cardinality=False) for f in spec.applicability
                ),
                "requirements": [
                    describe(f, spec_versions, with_cardinality=True) for f in spec.requirements
                ],
            }
        )
    return {"valid": True, "errors": [], "ifc_versions": versions, "specifications": specifications}


# Building an IDS from a draft -----------------------------------------------------------------------


def reject(message: str) -> WorkerError:
    return WorkerError(422, "INVALID_IDS_DRAFT", message)


class Vocabulary:
    """The names one IFC version defines: entities, their attributes, and property set templates."""

    def __init__(self, version: str) -> None:
        self.version = version
        self.schema = wrapper.schema_by_name(version)
        self.templates = pset_util.get_template("IFC4X3" if version.startswith("IFC4X3") else version)

    def entity(self, name: str) -> Any:
        try:
            declaration = self.schema.declaration_by_name(name)
        except RuntimeError:
            raise reject(f"unknown entity {name} in {self.version}") from None
        if not isinstance(declaration, wrapper.entity):
            raise reject(f"{name} is not an entity in {self.version}")
        return declaration

    def predefined_type(self, entity: Any, value: str | None) -> None:
        if value is None:
            return
        for attribute in entity.all_attributes():
            declared = attribute.type_of_attribute()
            if attribute.name() == "PredefinedType" and isinstance(declared, wrapper.named_type):
                items = declared.declared_type().enumeration_items()
                if value.upper() in items:
                    return
        raise reject(f"unknown predefined type {value} for {entity.name()} in {self.version}")

    def attribute(self, entity: Any, name: str) -> None:
        if name not in {a.name() for a in entity.all_attributes()}:
            raise reject(f"{entity.name()} has no attribute {name} in {self.version}")

    def value_type(self, name: str) -> str:
        try:
            declaration = self.schema.declaration_by_name(name)
        except RuntimeError:
            raise reject(f"unknown value type {name} in {self.version}") from None
        if not isinstance(declaration, wrapper.type_declaration):
            raise reject(f"{name} is not a value type in {self.version}")
        return declaration.name()

    def property(self, requirement: PropertyRequirement) -> None:
        if requirement.value_type is not None:
            self.value_type(requirement.value_type)
        if requirement.pset_name.startswith(EXTENSION_PREFIX):
            return
        template = self.templates.get_by_name(requirement.pset_name)
        if template is None:
            raise reject(f"unknown property set {requirement.pset_name} in {self.version}")
        found = next(
            (t for t in template.HasPropertyTemplates or () if t.Name == requirement.prop_name), None
        )
        if found is None:
            raise reject(f"{requirement.pset_name} has no property {requirement.prop_name} in {self.version}")
        expected = getattr(found, "PrimaryMeasureType", None)
        if requirement.value_type and expected and requirement.value_type.lower() != expected.lower():
            raise reject(
                f"{requirement.pset_name}.{requirement.prop_name} is {expected}, not {requirement.value_type}"
            )


def ids_value(value: Value) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def requirement_facet(vocabulary: Vocabulary, entity: Any, requirement: Requirement) -> Facet:
    if isinstance(requirement, PropertyRequirement):
        vocabulary.property(requirement)
        return ids.Property(
            propertySet=requirement.pset_name,
            baseName=requirement.prop_name,
            value=ids_value(requirement.value),
            dataType=requirement.value_type,
            cardinality=requirement.cardinality,
        )
    if isinstance(requirement, AttributeRequirement):
        vocabulary.attribute(entity, requirement.name)
        return ids.Attribute(
            name=requirement.name, value=ids_value(requirement.value), cardinality=requirement.cardinality
        )
    if isinstance(requirement, EntityRequirement):
        required = vocabulary.entity(requirement.name)
        vocabulary.predefined_type(required, requirement.predefined_type)
        return ids.Entity(name=required.name().upper(), predefinedType=requirement.predefined_type)
    return ids.Classification(
        value=ids_value(requirement.value), system=requirement.system, cardinality=requirement.cardinality
    )


def build_ids(draft_data: dict[str, Any]) -> dict[str, Any]:
    draft = IdsDraft.model_validate(draft_data)
    vocabulary = Vocabulary(draft.ifc_version)
    document = ids.Ids(title=draft.title)
    for item in draft.specifications:
        entity = vocabulary.entity(item.applicability.entity)
        vocabulary.predefined_type(entity, item.applicability.predefined_type)
        spec = ids.Specification(name=item.name, ifcVersion=[draft.ifc_version], description=item.description)
        spec.applicability.append(
            ids.Entity(name=entity.name().upper(), predefinedType=item.applicability.predefined_type)
        )
        spec.requirements += [requirement_facet(vocabulary, entity, r) for r in item.requirements]
        document.specifications.append(spec)
    xml = document.to_string()
    require_safe_xml(xml)
    errors = xsd_errors(xml)
    return {"xml": xml, "valid": not errors, "errors": errors}
