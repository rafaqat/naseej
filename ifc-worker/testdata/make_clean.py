"""Build a clean IFC4X3 model: one storey with walls, doors, slabs, AC units and planters.

Every standard value is where IFC puts it, so the model is the truth that `damage.py` corrupts and
`score.py` measures against. Geometry is simple extrusions placed on the storey, enough for a viewer.
"""

from __future__ import annotations

import math
import random
import uuid
from dataclasses import dataclass

import ifcopenshell
import ifcopenshell.api.aggregate
import ifcopenshell.api.attribute
import ifcopenshell.api.context
import ifcopenshell.api.geometry
import ifcopenshell.api.project
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.type
import ifcopenshell.api.unit
import ifcopenshell.guid
import numpy as np

AUTHORING_TOOL = "Autodesk Revit 2025 (ENU)"
GENERATOR = "Naseej demo generator (IfcOpenShell 0.9)"
TIMESTAMP = "2026-12-10T12:00:00"
EXTENSION_PSET = "CPset_DemoProgramme"
WALL_HEIGHT = 3.0
WALL_THICKNESS = 0.2


@dataclass(frozen=True)
class Counts:
    walls: int
    doors: int
    slabs: int
    ac_units: int
    planters: int


@dataclass(frozen=True)
class Layout:
    project: str
    building: str
    width: float
    depth: float


@dataclass(frozen=True)
class Wall:
    start: tuple[float, float]
    angle: float
    length: float
    external: bool


def deterministic_guid(rng: random.Random) -> str:
    return ifcopenshell.guid.compress(uuid.UUID(int=rng.getrandbits(128)).hex)


def restamp_guids(model: ifcopenshell.file, rng: random.Random, objects: bool) -> None:
    """Give rooted entities reproducible GlobalIds, so regenerated samples do not churn in git.

    With `objects=False` only relationships and property definitions change, so element ids stay put.
    """
    for entity in sorted(model.by_type("IfcRoot"), key=lambda e: e.id()):
        if objects or not entity.is_a("IfcObjectDefinition"):
            entity.GlobalId = deterministic_guid(rng)


def stamp_header(model: ifcopenshell.file, file_name: str) -> None:
    header = model.header.file_name
    header.name = file_name
    header.time_stamp = TIMESTAMP
    header.originating_system = AUTHORING_TOOL
    header.preprocessor_version = GENERATOR
    developer = model.create_entity("IfcOrganization", Name="Autodesk")
    model.create_entity(
        "IfcApplication",
        ApplicationDeveloper=developer,
        Version="2025",
        ApplicationFullName=AUTHORING_TOOL,
        ApplicationIdentifier="Revit",
    )


def placement(x: float, y: float, z: float, angle_deg: float = 0.0) -> np.ndarray:
    angle = math.radians(angle_deg)
    matrix = np.eye(4)
    matrix[0][0], matrix[0][1] = math.cos(angle), -math.sin(angle)
    matrix[1][0], matrix[1][1] = math.sin(angle), math.cos(angle)
    matrix[:3, 3] = (x, y, z)
    return matrix


def wall_layout(layout: Layout, count: int) -> list[Wall]:
    w, d = layout.width, layout.depth
    walls = [
        Wall((0.0, 0.0), 0.0, w, True),
        Wall((w, 0.0), 90.0, d, True),
        Wall((w, d), 180.0, w, True),
        Wall((0.0, d), 270.0, d, True),
    ][:count]
    inner = count - len(walls)
    for i in range(inner):
        x = w * (i + 1) / (inner + 1)
        walls.append(Wall((x, WALL_THICKNESS), 90.0, d - 2 * WALL_THICKNESS, False))
    return walls


class Builder:
    def __init__(self, layout: Layout, seed: int, file_name: str) -> None:
        self.rng = random.Random(seed)
        self.model = ifcopenshell.api.project.create_file(version="IFC4X3")
        stamp_header(self.model, file_name)
        project = self.root("IfcProject", layout.project)
        length = ifcopenshell.api.unit.add_si_unit(self.model, unit_type="LENGTHUNIT", prefix="MILLI")
        area = ifcopenshell.api.unit.add_si_unit(self.model, unit_type="AREAUNIT")
        volume = ifcopenshell.api.unit.add_si_unit(self.model, unit_type="VOLUMEUNIT")
        ifcopenshell.api.unit.assign_unit(self.model, units=[length, area, volume])
        model_context = ifcopenshell.api.context.add_context(self.model, context_type="Model")
        self.body = ifcopenshell.api.context.add_context(
            self.model,
            context_type="Model",
            context_identifier="Body",
            target_view="MODEL_VIEW",
            parent=model_context,
        )
        site = self.root("IfcSite", "Default")
        building = self.root("IfcBuilding", layout.building)
        self.storey = self.root("IfcBuildingStorey", "Level 1")
        self.storey.Elevation = 0.0
        ifcopenshell.api.aggregate.assign_object(self.model, relating_object=project, products=[site])
        ifcopenshell.api.aggregate.assign_object(self.model, relating_object=site, products=[building])
        ifcopenshell.api.aggregate.assign_object(self.model, relating_object=building, products=[self.storey])
        self.types: dict[str, ifcopenshell.entity_instance] = {}

    def root(
        self, ifc_class: str, name: str, predefined_type: str | None = None
    ) -> ifcopenshell.entity_instance:
        return ifcopenshell.api.root.create_entity(
            self.model, ifc_class=ifc_class, name=name, predefined_type=predefined_type
        )

    def revit_id(self) -> str:
        return str(self.rng.randint(300000, 999999))

    def type_of(self, ifc_class: str, name: str, predefined_type: str) -> ifcopenshell.entity_instance:
        if name not in self.types:
            self.types[name] = self.root(ifc_class, name, predefined_type)
        return self.types[name]

    def place(
        self,
        product: ifcopenshell.entity_instance,
        representation: ifcopenshell.entity_instance,
        matrix: np.ndarray,
        element_type: ifcopenshell.entity_instance | None,
    ) -> None:
        if element_type is not None:
            ifcopenshell.api.type.assign_type(
                self.model, related_objects=[product], relating_type=element_type
            )
        ifcopenshell.api.geometry.edit_object_placement(self.model, product=product, matrix=matrix)
        ifcopenshell.api.geometry.assign_representation(
            self.model, product=product, representation=representation
        )
        ifcopenshell.api.spatial.assign_container(
            self.model, relating_structure=self.storey, products=[product]
        )

    def pset(self, product: ifcopenshell.entity_instance, name: str, properties: dict) -> None:
        pset = ifcopenshell.api.pset.add_pset(self.model, product=product, name=name)
        ifcopenshell.api.pset.edit_pset(self.model, pset=pset, properties=properties)

    def box(self, length: float, height: float, thickness: float) -> ifcopenshell.entity_instance:
        return ifcopenshell.api.geometry.add_wall_representation(
            self.model, context=self.body, length=length, height=height, thickness=thickness
        )


def build_clean(layout: Layout, counts: Counts, seed: int, file_name: str) -> ifcopenshell.file:
    """A clean model whose standard psets and attributes hold the truth for every demo field."""
    b = Builder(layout, seed, file_name)
    walls = wall_layout(layout, counts.walls)
    wall_type = b.type_of("IfcWallType", "Basic Wall:Generic - 200mm", "STANDARD")
    for wall in walls:
        tag = b.revit_id()
        product = b.root("IfcWall", f"Basic Wall:Generic - 200mm:{tag}", "STANDARD")
        product.Tag = tag
        x, y = wall.start
        b.place(
            product,
            b.box(wall.length, WALL_HEIGHT, WALL_THICKNESS),
            placement(x, y, 0.0, wall.angle),
            wall_type,
        )
        b.pset(
            product,
            "Pset_WallCommon",
            {
                "IsExternal": wall.external,
                "Status": [b.rng.choice(["NEW", "EXISTING"])],
                "ThermalTransmittance": 0.35 if wall.external else 1.8,
            },
        )

    sizes = [(900, 2100), (1000, 2100), (800, 2100)]
    for i in range(counts.doors):
        width, height = sizes[0] if i == 0 else b.rng.choice(sizes)
        rating = "EI60" if i == 0 else b.rng.choice(["EI30", "EI60", "EI90"])
        type_name = f"Single-Flush:{width} x {height}mm"
        door_type = b.type_of("IfcDoorType", type_name, "DOOR")
        door_type.OperationType = "SINGLE_SWING_LEFT"
        tag = b.revit_id()
        product = b.root("IfcDoor", f"{type_name}:{tag}", "DOOR")
        product.Tag = tag
        ifcopenshell.api.attribute.edit_attributes(
            b.model,
            product=product,
            attributes={"OverallWidth": float(width), "OverallHeight": float(height)},
        )
        host = walls[i % len(walls)]
        along = 1.0 + 1.6 * (i // len(walls))
        angle = math.radians(host.angle)
        x = host.start[0] + along * math.cos(angle)
        y = host.start[1] + along * math.sin(angle)
        representation = ifcopenshell.api.geometry.add_door_representation(
            b.model, context=b.body, overall_width=float(width), overall_height=float(height)
        )
        b.place(product, representation, placement(x, y, 0.0, host.angle), door_type)
        b.pset(product, "Pset_DoorCommon", {"FireRating": rating})
        b.pset(product, EXTENSION_PSET, {"AssetTag": f"NEOM-DR-{i + 1:04d}"})

    slab_type = b.type_of("IfcSlabType", "Floor:Generic 200mm", "FLOOR")
    outline = [(0.0, 0.0), (layout.width, 0.0), (layout.width, layout.depth), (0.0, layout.depth)]
    for i in range(counts.slabs):
        tag = b.revit_id()
        product = b.root("IfcSlab", f"Floor:Generic 200mm:{tag}", "FLOOR")
        product.Tag = tag
        representation = ifcopenshell.api.geometry.add_slab_representation(
            b.model, context=b.body, depth=0.2, polyline=outline
        )
        b.place(product, representation, placement(0.0, 0.0, -0.2 + i * WALL_HEIGHT), slab_type)
        b.pset(product, "Pset_SlabCommon", {"LoadBearing": True})

    ac_type = b.type_of("IfcUnitaryEquipmentType", "Split AC 35kW", "AIRCONDITIONINGUNIT")
    b.pset(
        ac_type,
        "Pset_ManufacturerTypeInformation",
        {"Manufacturer": "Gulf Cool", "ModelReference": "GC-SAC-35"},
    )
    for i in range(counts.ac_units):
        product = b.root("IfcUnitaryEquipment", f"AC-{i + 1:02d}", "AIRCONDITIONINGUNIT")
        x = layout.width * (i + 1) / (counts.ac_units + 1)
        b.place(product, b.box(1.0, 0.35, 0.25), placement(x - 0.5, layout.depth - 0.45, 2.4), ac_type)
        b.pset(product, "Pset_UnitaryEquipmentTypeAirConditioningUnit", {"SensibleCoolingCapacity": 35000.0})
        b.pset(product, EXTENSION_PSET, {"AssetTag": f"NEOM-AC-{i + 1:04d}"})

    planter_type = b.type_of("IfcBuildingElementProxyType", "Planter Box", "NOTDEFINED")
    for i in range(counts.planters):
        product = b.root("IfcBuildingElementProxy", f"PL-{i + 1:02d}")
        b.place(product, b.box(1.2, 0.6, 0.5), placement(0.6 + 2.0 * i, 0.6, 0.0), planter_type)

    restamp_guids(b.model, random.Random(seed * 7919), objects=True)
    return b.model
