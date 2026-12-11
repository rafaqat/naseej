"""Writes data/ids/baseline_hygiene.ids (usage: python scripts/make_baseline_ids.py data/ids/baseline_hygiene.ids). Rule list adapted from opensource-construction/model-checker (Apache-2.0)."""
import sys
from pathlib import Path

ELEMENTS = ["IFCWALL", "IFCSLAB", "IFCDOOR", "IFCWINDOW", "IFCCOLUMN", "IFCBEAM", "IFCROOF", "IFCSTAIR",
            "IFCSTAIRFLIGHT", "IFCRAMP", "IFCRAILING", "IFCCOVERING", "IFCCURTAINWALL", "IFCMEMBER", "IFCPLATE",
            "IFCFOOTING", "IFCPILE", "IFCFURNISHINGELEMENT", "IFCBUILDINGELEMENTPROXY", "IFCUNITARYEQUIPMENT"]
TYPES = ["IFCWALLTYPE", "IFCSLABTYPE", "IFCDOORTYPE", "IFCWINDOWTYPE", "IFCCOLUMNTYPE", "IFCBEAMTYPE",
         "IFCROOFTYPE", "IFCSTAIRTYPE", "IFCRAILINGTYPE", "IFCCOVERINGTYPE", "IFCMEMBERTYPE", "IFCPLATETYPE",
         "IFCBUILDINGELEMENTPROXYTYPE", "IFCUNITARYEQUIPMENTTYPE"]
VERSIONS = "IFC4 IFC4X3_ADD2"


def simple(v):
    return f"<simpleValue>{v}</simpleValue>"


def enum(values):
    opts = "".join(f'<xs:enumeration value="{v}"/>' for v in values)
    return f'<xs:restriction base="xs:string">{opts}</xs:restriction>'


def entity(names):
    name = simple(names) if isinstance(names, str) else enum(names)
    return f"<entity><name>{name}</name></entity>"


def attribute(name, cardinality="required", value=None):
    v = f"<value>{simple(value)}</value>" if value else ""
    return f'<attribute cardinality="{cardinality}"><name>{simple(name)}</name>{v}</attribute>'


def part_of(parent, relation=None):
    rel = f' relation="{relation}"' if relation else ""
    return f'<partOf cardinality="required"{rel}>{entity(parent)}</partOf>'


def spec(name, description, applicability, requirements, min_occurs="0"):
    return (f'<specification name="{name}" description="{description}" ifcVersion="{VERSIONS}">'
            f'<applicability minOccurs="{min_occurs}" maxOccurs="unbounded">{applicability}</applicability>'
            f"<requirements>{requirements}</requirements></specification>")


SPECS = [
    spec("Project has a name", "IfcProject Name is filled in.", entity("IFCPROJECT"), attribute("Name"), "1"),
    spec("Site has a name", "IfcSite Name is filled in.", entity("IFCSITE"), attribute("Name")),
    spec("Building has a name", "IfcBuilding Name is filled in.", entity("IFCBUILDING"), attribute("Name")),
    spec("Storeys have names", "Every IfcBuildingStorey has a Name.", entity("IFCBUILDINGSTOREY"), attribute("Name")),
    spec("Spaces have names", "Every IfcSpace has a Name.", entity("IFCSPACE"), attribute("Name")),
    spec("Elements have names", "Every physical element has a Name.", entity(ELEMENTS), attribute("Name")),
    spec("Elements have descriptions", "Every physical element has a Description.", entity(ELEMENTS), attribute("Description")),
    spec("Types have names", "Every type object has a Name.", entity(TYPES), attribute("Name")),
    spec("Elements sit on a storey", "Every physical element is contained in a building storey.", entity(ELEMENTS),
         part_of("IFCBUILDINGSTOREY", "IFCRELCONTAINEDINSPATIALSTRUCTURE")),
    spec("Elements belong to a building", "Every physical element is part of a building.", entity(ELEMENTS), part_of("IFCBUILDING")),
    spec("Elements belong to a site", "Every physical element is part of a site.", entity(ELEMENTS), part_of("IFCSITE")),
    spec("Elements belong to the project", "Every physical element is part of the project.", entity(ELEMENTS), part_of("IFCPROJECT")),
    spec("Elements have a material", "Every physical element has a material.", entity(ELEMENTS), '<material cardinality="required"/>'),
    spec("Predefined types are defined", "No element leaves PredefinedType as NOTDEFINED.", entity(ELEMENTS),
         attribute("PredefinedType", "prohibited", "NOTDEFINED")),
]

xml = ('<?xml version="1.0" encoding="UTF-8"?>\n'
       '<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema" '
       'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
       'xsi:schemaLocation="http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd">'
       "<info><title>Baseline model hygiene</title>"
       "<description>Basic data quality checks for every upload. Rule list adapted from "
       "opensource-construction/model-checker (Apache-2.0).</description><author>naseej@example.com</author></info>"
       "<specifications>" + "".join(SPECS) + "</specifications></ids>\n")
Path(sys.argv[1]).write_text(xml, encoding="utf-8")
print(f"wrote {len(SPECS)} specifications")
