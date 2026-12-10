"""Apply approved mapping operations to an IFC file (`POST /repair`, docs/contracts.md §5)."""

from __future__ import annotations

import datetime
from collections.abc import Callable
from typing import Annotated, Any, Literal

import ifcopenshell
import ifcopenshell.api.attribute
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.type
import ifcopenshell.ifcopenshell_wrapper as wrapper
import ifcopenshell.util.element as element_util
import ifcopenshell.util.pset as pset_util
from pydantic import BaseModel, Field

from app.ifc_read import open_ifc, predefined_type, scalar
from app.transforms import TransformError, compile_chain, run_chain

AUDIT_PSET = "CPset_ComplianceLayerAudit"


class TransformSpec(BaseModel):
    name: str
    args: dict[str, Any] = Field(default_factory=dict)


class SourceRef(BaseModel):
    pset_name: str
    prop_name: str
    source: Literal["instance", "type"] = "instance"


class PropertyTarget(BaseModel):
    kind: Literal["property"]
    pset_name: str
    prop_name: str
    value_type: str
    transforms: list[TransformSpec] = Field(default_factory=list)


class AttributeTarget(BaseModel):
    kind: Literal["attribute"]
    ifc_class: str
    attribute_name: str
    value_type: str
    transforms: list[TransformSpec] = Field(default_factory=list)


class ClassTarget(BaseModel):
    kind: Literal["class"]
    ifc_class: str
    predefined_type: str | None = None
    transforms: list[TransformSpec] = Field(default_factory=list)


class ExtensionTarget(BaseModel):
    kind: Literal["extension"]
    prop_name: str
    value_type: str = "IfcLabel"
    transforms: list[TransformSpec] = Field(default_factory=list)


Target = Annotated[
    PropertyTarget | AttributeTarget | ClassTarget | ExtensionTarget, Field(discriminator="kind")
]


class Operation(BaseModel):
    global_id: str
    rule_id: str
    outcome: Literal["property", "classify", "transform", "extension"]
    source: SourceRef
    targets: list[Target] = Field(min_length=1)


class Plan(BaseModel):
    programme_code: str = Field(pattern=r"^[A-Za-z0-9_]+$")
    operations: list[Operation]

    def check_transforms(self) -> None:
        """Raise `InvalidTransform` for any chain that can never run."""
        for operation in self.operations:
            for target in operation.targets:
                compile_chain([t.model_dump() for t in target.transforms])


class CastError(Exception):
    pass


def _simple_kind(model: ifcopenshell.file, value_type: str) -> str:
    try:
        declaration = wrapper.schema_by_name(model.schema_identifier).declaration_by_name(value_type)
    except Exception:  # noqa: BLE001 - the wrapper raises a bare RuntimeError for unknown names
        raise CastError(f"cast: unknown value type {value_type}") from None
    if not isinstance(declaration, wrapper.type_declaration):
        raise CastError(f"cast: {value_type} is not a value type")
    kind = declaration.declared_type()
    while isinstance(kind, wrapper.named_type):
        kind = kind.declared_type().declared_type()
    if not isinstance(kind, wrapper.simple_type):
        raise CastError(f"cast: {value_type} is not a simple value type")
    return kind.declared_type()


def cast(model: ifcopenshell.file, value: Any, value_type: str) -> Any:
    kind = _simple_kind(model, value_type)
    try:
        if kind == "string":
            if isinstance(value, float) and value.is_integer():
                value = int(value)
            return str(value)
        if kind in ("boolean", "logical") and isinstance(value, bool):
            return value
        if kind in ("real", "number") and not isinstance(value, bool):
            return float(value)
        if kind == "integer" and not isinstance(value, bool) and float(value).is_integer():
            return int(float(value))
    except (TypeError, ValueError):
        pass
    raise CastError(f"cast: cannot cast {value!r} to {value_type}")


def _is_enumerated(model: ifcopenshell.file, pset_name: str, prop_name: str) -> bool:
    template = pset_util.get_template(model.schema).get_by_name(pset_name)
    if template is None:
        return False
    return any(
        t.Name == prop_name and t.TemplateType == "P_ENUMERATEDVALUE"
        for t in template.HasPropertyTemplates or ()
    )


def write_property(
    model: ifcopenshell.file,
    owner: ifcopenshell.entity_instance,
    pset_name: str,
    prop_name: str,
    value: Any,
    value_type: str,
) -> Any:
    typed = cast(model, value, value_type)
    found = element_util.get_pset(owner, pset_name, should_inherit=False)
    pset = (
        model.by_id(found["id"])
        if found
        else ifcopenshell.api.pset.add_pset(model, product=owner, name=pset_name)
    )
    payload = (
        [typed] if _is_enumerated(model, pset_name, prop_name) else model.create_entity(value_type, typed)
    )
    ifcopenshell.api.pset.edit_pset(model, pset=pset, properties={prop_name: payload})
    return typed


def read_source(element: ifcopenshell.entity_instance, source: SourceRef) -> Any:
    owner = element if source.source == "instance" else element_util.get_type(element)
    if owner is None:
        return None
    value = element_util.get_pset(owner, source.pset_name, source.prop_name, should_inherit=False)
    if isinstance(value, list | tuple):
        return "; ".join(str(scalar(v)) for v in value)
    return value


class Repair:
    def __init__(self, model: ifcopenshell.file, programme_code: str) -> None:
        self.model = model
        self.extension_pset = f"CPset_{programme_code}"
        self.applied: list[dict[str, Any]] = []
        self.skipped: list[dict[str, Any]] = []
        self.rules_by_element: dict[str, list[str]] = {}
        self.properties_written = 0
        self.types_split = 0
        self.pending_classes: dict[str, ClassTarget] = {}
        self.writers: dict[str, Callable[[ifcopenshell.entity_instance, Operation, Any, Any], dict]] = {
            "property": self.write_property_target,
            "attribute": self.write_attribute_target,
            "class": self.write_class_target,
            "extension": self.write_extension_target,
        }

    def element(self, global_id: str) -> ifcopenshell.entity_instance | None:
        try:
            return self.model.by_guid(global_id)
        except RuntimeError:
            return None

    def skip(self, operation: Operation, reason: str) -> None:
        self.skipped.append(
            {"global_id": operation.global_id, "rule_id": operation.rule_id, "reason": reason}
        )

    def apply(self, operation: Operation) -> None:
        element = self.element(operation.global_id)
        if element is None:
            self.skip(operation, "element not found")
            return
        source = operation.source
        value = read_source(element, source)
        if value is None:
            self.skip(
                operation, f"source {source.pset_name}.{source.prop_name} not found on the {source.source}"
            )
            return
        after = []
        for target in operation.targets:
            try:
                result = run_chain(compile_chain([t.model_dump() for t in target.transforms]), value)
                after.append(self.writers[target.kind](element, operation, target, result))
            except (TransformError, CastError) as error:
                self.skip(operation, str(error))
            except Exception as error:  # noqa: BLE001 - one bad target must not stop the rest of the plan
                self.skip(operation, f"{target.kind}: {type(error).__name__}: {error}")
            element = self.element(operation.global_id)
        if after:
            before = {"pset_name": source.pset_name, "prop_name": source.prop_name, "value": value}
            self.applied.append(
                {
                    "global_id": operation.global_id,
                    "rule_id": operation.rule_id,
                    "before": before,
                    "after": after,
                }
            )
            rules = self.rules_by_element.setdefault(operation.global_id, [])
            if operation.rule_id not in rules:
                rules.append(operation.rule_id)

    def write_property_target(self, element, operation, target: PropertyTarget, value) -> dict:
        owner = (
            element if operation.source.source == "instance" else (element_util.get_type(element) or element)
        )
        typed = write_property(
            self.model, owner, target.pset_name, target.prop_name, value, target.value_type
        )
        self.properties_written += 1
        return {
            "kind": "property",
            "pset_name": target.pset_name,
            "prop_name": target.prop_name,
            "value": typed,
        }

    def write_extension_target(self, element, operation, target: ExtensionTarget, value) -> dict:
        typed = write_property(
            self.model, element, self.extension_pset, target.prop_name, value, target.value_type
        )
        self.properties_written += 1
        return {
            "kind": "extension",
            "pset_name": self.extension_pset,
            "prop_name": target.prop_name,
            "value": typed,
        }

    def write_attribute_target(self, element, operation, target: AttributeTarget, value) -> dict:
        if not element.is_a(target.ifc_class):
            raise CastError(f"attribute: element is {element.is_a()}, not {target.ifc_class}")
        if target.attribute_name not in element.get_attribute_names():
            raise CastError(f"attribute: {element.is_a()} has no attribute {target.attribute_name}")
        typed = cast(self.model, value, target.value_type)
        ifcopenshell.api.attribute.edit_attributes(
            self.model, product=element, attributes={target.attribute_name: typed}
        )
        self.properties_written += 1
        return {
            "kind": "attribute",
            "ifc_class": target.ifc_class,
            "attribute_name": target.attribute_name,
            "value": typed,
        }

    def write_class_target(self, element, operation, target: ClassTarget, _value) -> dict:
        """Record the new class; `reclassify_pending` applies all of them per element after the classify pass."""
        if operation.outcome != "classify":
            raise CastError("class: a class target needs outcome classify")
        schema = ifcopenshell.schema_by_name(self.model.schema)
        try:
            declaration = schema.declaration_by_name(target.ifc_class)
        except RuntimeError:
            raise CastError(f"class: {target.ifc_class} is not in {self.model.schema}") from None
        if not declaration._is("IfcElement") or declaration.is_abstract():
            raise CastError(
                f"class: {target.ifc_class} is not a concrete element class in {self.model.schema}"
            )
        self.pending_classes.setdefault(operation.global_id, target)
        return {"kind": "class", "ifc_class": target.ifc_class, "predefined_type": target.predefined_type}

    def reclassify_pending(self) -> None:
        by_target: dict[tuple[str, str | None], list[str]] = {}
        for global_id, target in self.pending_classes.items():
            by_target.setdefault((target.ifc_class, target.predefined_type), []).append(global_id)
        for (ifc_class, predefined), global_ids in by_target.items():
            self.reclassify(global_ids, ifc_class, predefined)
        self.pending_classes.clear()

    def reclassify(self, global_ids: list[str], ifc_class: str, predefined: str | None) -> None:
        """Reclassify exactly these elements.

        `reassign_class` on an occurrence also converts its type and every other occurrence of that type, so
        elements that share a type with elements that stay first move to a copy of the type.
        """
        groups: dict[tuple[str, int | str], list[str]] = {}
        for global_id in global_ids:
            element = self.model.by_guid(global_id)
            if _class_of(element) == (ifc_class, predefined):
                continue
            element_type = element_util.get_type(element)
            key = ("type", element_type.id()) if element_type is not None else ("element", global_id)
            groups.setdefault(key, []).append(global_id)
        for members in groups.values():
            elements = [self.model.by_guid(g) for g in members]
            element_type = element_util.get_type(elements[0])
            if element_type is not None and any(
                o.GlobalId not in members for o in element_util.get_types(element_type)
            ):
                copy = ifcopenshell.api.root.copy_class(self.model, product=element_type)
                ifcopenshell.api.type.assign_type(
                    self.model, related_objects=elements, relating_type=copy, should_map_representations=False
                )
                self.types_split += 1
            ifcopenshell.api.root.reassign_class(
                self.model, product=elements[0], ifc_class=ifc_class, predefined_type=predefined
            )
            for global_id in members[1:]:
                element = self.model.by_guid(global_id)
                if _class_of(element) != (ifc_class, predefined):
                    ifcopenshell.api.root.reassign_class(
                        self.model, product=element, ifc_class=ifc_class, predefined_type=predefined
                    )

    def write_audit(self, repaired_at: str) -> None:
        for global_id, rule_ids in self.rules_by_element.items():
            element = self.model.by_guid(global_id)
            earlier = element_util.get_pset(element, AUDIT_PSET, "AppliedRuleIds", should_inherit=False)
            merged = [r for r in (earlier or "").split(";") if r]
            merged += [r for r in rule_ids if r not in merged]
            write_property(self.model, element, AUDIT_PSET, "AppliedRuleIds", ";".join(merged), "IfcText")
            write_property(self.model, element, AUDIT_PSET, "RepairedAt", repaired_at, "IfcLabel")


def _class_of(element: ifcopenshell.entity_instance) -> tuple[str, str | None]:
    return element.is_a(), predefined_type(element, element_util.get_type(element))


def _classes(model: ifcopenshell.file) -> dict[str, tuple[str, str | None]]:
    return {e.GlobalId: _class_of(e) for e in model.by_type("IfcElement")}


def repair_file(in_path: str, out_path: str, plan_data: dict[str, Any]) -> dict[str, Any]:
    plan = Plan.model_validate(plan_data)
    model = open_ifc(in_path)
    before = _classes(model)
    repair = Repair(model, plan.programme_code)
    for operation in (op for op in plan.operations if op.outcome == "classify"):
        repair.apply(operation)
    repair.reclassify_pending()
    for operation in (op for op in plan.operations if op.outcome != "classify"):
        repair.apply(operation)
    repair.write_audit(datetime.datetime.now(datetime.UTC).replace(microsecond=0).isoformat())
    model.write(out_path)
    after = _classes(model)
    return {
        "applied": repair.applied,
        "skipped": repair.skipped,
        "stats": {
            "elements_changed": len(repair.rules_by_element),
            "properties_written": repair.properties_written,
            "elements_reclassified": sum(1 for gid, cls in after.items() if before.get(gid, cls) != cls),
            "types_split": repair.types_split,
        },
    }
