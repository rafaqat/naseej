"""Build a small exporter-damaged IFC2X3 model: two walls, a door and a column exported as a proxy.

IFC2X3 needs an owner history on every rooted entity, so the model gets a person, an organisation and an
application first, and IfcOpenShell's api is told to use them.
"""

from __future__ import annotations

import ifcopenshell
import ifcopenshell.api.aggregate
import ifcopenshell.api.owner
import ifcopenshell.api.owner.settings
import ifcopenshell.api.project
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.type
import ifcopenshell.api.unit

AUTHORING_TOOL = "Autodesk Revit 2019 (ENU)"


def add_owner(model: ifcopenshell.file) -> None:
    person = ifcopenshell.api.owner.add_person(model, identification="exporter", family_name="Export")
    organisation = ifcopenshell.api.owner.add_organisation(model, identification="AB", name="Al Bina")
    user = ifcopenshell.api.owner.add_person_and_organisation(model, person=person, organisation=organisation)
    developer = ifcopenshell.api.owner.add_organisation(model, identification="ADSK", name="Autodesk")
    application = ifcopenshell.api.owner.add_application(
        model,
        application_developer=developer,
        version="2019",
        application_full_name=AUTHORING_TOOL,
        application_identifier="Revit",
    )
    ifcopenshell.api.owner.settings.get_user = lambda _file: user
    ifcopenshell.api.owner.settings.get_application = lambda _file: application


def build_ifc2x3() -> ifcopenshell.file:
    model = ifcopenshell.api.project.create_file(version="IFC2X3")
    model.header.file_name.originating_system = AUTHORING_TOOL
    add_owner(model)
    try:
        project = ifcopenshell.api.root.create_entity(model, ifc_class="IfcProject", name="Legacy Villa")
        ifcopenshell.api.unit.assign_unit(model)
        storey = ifcopenshell.api.root.create_entity(model, ifc_class="IfcBuildingStorey", name="Level 1")
        ifcopenshell.api.aggregate.assign_object(model, relating_object=project, products=[storey])

        def element(ifc_class: str, name: str, custom: dict[str, dict]) -> ifcopenshell.entity_instance:
            product = ifcopenshell.api.root.create_entity(model, ifc_class=ifc_class, name=name)
            ifcopenshell.api.spatial.assign_container(model, relating_structure=storey, products=[product])
            for pset_name, properties in custom.items():
                pset = ifcopenshell.api.pset.add_pset(model, product=product, name=pset_name)
                ifcopenshell.api.pset.edit_pset(model, pset=pset, properties=properties)
            return product

        element("IfcWall", "W-01", {"Identity Data": {"Ext": "Yes"}})
        element("IfcWall", "W-02", {"Identity Data": {"Ext": "No"}})
        element("IfcDoor", "D-01", {"Dimensions": {"Size": "900x2100"}})
        column = element("IfcBuildingElementProxy", "C-01", {})
        column_type = ifcopenshell.api.root.create_entity(
            model, ifc_class="IfcBuildingElementProxyType", name="Concrete Column 400"
        )
        ifcopenshell.api.type.assign_type(model, related_objects=[column], relating_type=column_type)
        pset = ifcopenshell.api.pset.add_pset(model, product=column_type, name="Identity Data")
        ifcopenshell.api.pset.edit_pset(model, pset=pset, properties={"Family": "Concrete Column 400"})
    finally:
        ifcopenshell.api.owner.settings.factory_reset()
    return model
