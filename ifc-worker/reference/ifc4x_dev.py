"""Read buildingSMART's IFC4.x-development repository (SPEC §7b step 4, §7d; docs/contracts.md §7a).

`fetch` keeps a shallow, sparse, blob-filtered clone under `data/reference/cache/IFC4.x-development` with
only `docs/properties/`, `schemas/*.uml` and `schemas/mvd/GeneralUsage/ObjectTyping.csv`. The other
functions are pure readers over that tree, or over file text read from any commit.
"""

from __future__ import annotations

import csv
import io
import re
import subprocess
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from lxml import etree

REPO_URL = "https://github.com/buildingSMART/IFC4.x-development.git"
SPARSE = ["/docs/properties/", "/schemas/*.uml", "/schemas/mvd/GeneralUsage/ObjectTyping.csv"]
OBJECT_TYPING = "schemas/mvd/GeneralUsage/ObjectTyping.csv"
XMI = "{http://www.omg.org/spec/XMI/20131001}"
_TYPE_ENUM_LITERAL = re.compile(r"^(Ifc\w+?)TypeEnum[._](\w+)$")


def git(*args: str, cwd: Path | None = None, timeout: int = 600) -> str:
    return subprocess.run(
        ["git", *args], cwd=cwd, capture_output=True, text=True, timeout=timeout, check=True
    ).stdout


@dataclass(frozen=True)
class Checkout:
    path: Path
    pinned: str
    latest: str


def remote_head(url: str, ref: str) -> str:
    found = git("ls-remote", url, ref, timeout=60).split()
    if not found:
        raise RuntimeError(f"ref {ref} not found in {url}")
    return found[0]


def fetch(folder: Path, url: str, pinned: str | None, latest_ref: str) -> Checkout:
    """Check out `pinned` (or the latest commit when nothing is pinned) with the files this index reads."""
    latest = remote_head(url, latest_ref)
    pinned = pinned or latest
    if not (folder / ".git").exists():
        folder.parent.mkdir(parents=True, exist_ok=True)
        git(
            "clone",
            "--quiet",
            "--no-checkout",
            "--depth",
            "1",
            "--filter=blob:none",
            "--sparse",
            url,
            str(folder),
        )
    git("sparse-checkout", "set", "--no-cone", *SPARSE, cwd=folder)
    for commit in dict.fromkeys([pinned, latest]):
        git("fetch", "--quiet", "--depth", "1", "--filter=blob:none", "origin", commit, cwd=folder)
    git("checkout", "--quiet", "--detach", pinned, cwd=folder)
    return Checkout(folder, pinned, latest)


# Definitions and type pairing -----------------------------------------------------------------------


def markdown_definition(text: str) -> str:
    """The text under the title of a `docs/properties/<letter>/<Name>.md` page, unchanged."""
    lines = text.strip().splitlines()
    if len(lines) >= 2 and set(lines[1].strip()) <= {"=", "-"} and lines[1].strip():
        lines = lines[2:]
    return "\n".join(lines).strip()


def definitions(root: Path) -> dict[str, str]:
    found = {}
    for page in sorted((root / "docs" / "properties").glob("*/*.md")):
        text = markdown_definition(page.read_text(encoding="utf-8"))
        if text:
            found[page.stem] = text
    return found


def object_typing(text: str) -> dict[str, str]:
    """ObjectTyping.csv: occurrence class -> its type class."""
    return {
        row["ApplicableEntity"].strip(): row["RelatingType"].strip()
        for row in csv.DictReader(io.StringIO(text))
        if row.get("ApplicableEntity") and row.get("RelatingType")
    }


# UML property sets ----------------------------------------------------------------------------------


@dataclass
class UmlSet:
    name: str
    set_kind: str
    props: dict[str, tuple[str, str | None, list[str] | None]] = field(default_factory=dict)
    applicable: list[dict[str, str | None]] = field(default_factory=list)


def _reference(node: Any) -> str:
    target = node.get("href") or node.get("idref") or ""
    return target.rsplit("#", 1)[-1]


def _applicability(supplier: str) -> list[dict[str, str | None]]:
    name = supplier.removeprefix("cl_")
    literal = _TYPE_ENUM_LITERAL.match(name)
    if literal:
        entity, value = literal.groups()
        return [
            {"ifc_class": entity, "predefined_type": value},
            {"ifc_class": f"{entity}Type", "predefined_type": value},
        ]
    return [{"ifc_class": name, "predefined_type": None}]


def uml_sets(texts: Iterable[bytes]) -> dict[str, UmlSet]:
    """Property and quantity sets declared in the `schemas/*.uml` files (XMI, ids cross files)."""
    classes, enumerations, dependencies = [], {}, []
    for text in texts:
        root = etree.fromstring(text, parser=etree.XMLParser(resolve_entities=False, no_network=True))
        for node in root.iter("packagedElement"):
            kind = node.get(f"{XMI}type")
            if kind == "uml:Class" and (node.get("name") or "").startswith(("Pset_", "Qto_")):
                classes.append(node)
            elif kind == "uml:Enumeration":
                enumerations[node.get(f"{XMI}id")] = [
                    literal.get("name") for literal in node.findall("ownedLiteral")
                ]
            elif kind == "uml:Dependency":
                dependencies.append((node.get("client"), node.get("supplier")))
    sets: dict[str, UmlSet] = {}
    for node in classes:
        name = node.get("name")
        comments = [body.text or "" for body in node.iter("body")]
        is_qto = name.startswith("Qto_") or any(c.startswith("QTO_") for c in comments)
        uml_set = UmlSet(name, "qto" if is_qto else "pset")
        for prop in node.findall("ownedAttribute"):
            type_node = prop.find("type")
            target = _reference(type_node) if type_node is not None else prop.get("type") or ""
            if target.startswith("en_"):
                uml_set.props[prop.get("name")] = ("enumerated", "IfcLabel", enumerations.get(target))
            elif target.startswith("dt_"):
                uml_set.props[prop.get("name")] = ("single", target.removeprefix("dt_"), None)
            else:
                uml_set.props[prop.get("name")] = ("reference", target.removeprefix("cl_") or None, None)
        sets[name] = uml_set
    for client, supplier in dependencies:
        uml_set = sets.get((client or "").removeprefix("cl_"))
        if uml_set is not None and supplier:
            uml_set.applicable += _applicability(supplier)
    return sets


def read_uml(root: Path) -> dict[str, UmlSet]:
    return uml_sets(path.read_bytes() for path in sorted((root / "schemas").glob("*.uml")))


def uml_only(uml: dict[str, UmlSet], templates: dict[str, set[str]]) -> list[tuple[UmlSet, str]]:
    """(set, property) pairs the UML declares and IfcOpenShell's templates do not."""
    return [
        (uml_set, prop)
        for name, uml_set in sorted(uml.items())
        for prop in uml_set.props
        if prop not in templates.get(name, set())
    ]


# Change report --------------------------------------------------------------------------------------


def diff_sets(old: dict[str, UmlSet], new: dict[str, UmlSet]) -> dict[str, list[str]]:
    """Added, removed and changed sets and properties between two readings of the UML."""
    added = [n for n in sorted(new.keys() - old.keys())]
    removed = [n for n in sorted(old.keys() - new.keys())]
    changed = []
    for name in sorted(old.keys() & new.keys()):
        before, after = old[name], new[name]
        added += [f"{name}.{p}" for p in sorted(after.props.keys() - before.props.keys())]
        removed += [f"{name}.{p}" for p in sorted(before.props.keys() - after.props.keys())]
        for prop in sorted(before.props.keys() & after.props.keys()):
            if before.props[prop] != after.props[prop]:
                changed.append(f"{name}.{prop}")
        if sorted(map(str, before.applicable)) != sorted(map(str, after.applicable)):
            changed.append(name)
    return {"added": added, "removed": removed, "changed": changed}


def _show_files(folder: Path, commit: str, paths: list[str]) -> Iterable[bytes]:
    """The files that exist at `commit`; a file added or removed by the change is missing on one side."""
    for path in paths:
        shown = subprocess.run(
            ["git", "show", f"{commit}:{path}"], cwd=folder, capture_output=True, timeout=300, check=False
        )
        if shown.returncode == 0:
            yield shown.stdout


def changes(checkout: Checkout) -> dict[str, Any]:
    """What changed in the property sets between the pinned commit and the latest one."""
    report: dict[str, Any] = {"pinned": checkout.pinned, "latest": checkout.latest, "commits": 0}
    if checkout.pinned == checkout.latest:
        return report | {"added": [], "removed": [], "changed": []}
    folder = checkout.path
    since = git("log", "-1", "--format=%cI", checkout.pinned, cwd=folder).strip()
    git(
        "fetch",
        "--quiet",
        "--filter=tree:0",
        f"--shallow-since={since}",
        "origin",
        checkout.latest,
        cwd=folder,
    )
    report["commits"] = int(git("rev-list", "--count", f"{checkout.pinned}..{checkout.latest}", cwd=folder))
    names = git(
        "diff",
        "--name-only",
        checkout.pinned,
        checkout.latest,
        "--",
        "schemas",
        "docs/properties",
        cwd=folder,
    ).split()
    umls = [n for n in names if n.startswith("schemas/") and n.endswith(".uml")]
    changed_definitions = {Path(n).stem for n in names if n.startswith("docs/properties/")}
    found = diff_sets(
        uml_sets(_show_files(folder, checkout.pinned, umls)),
        uml_sets(_show_files(folder, checkout.latest, umls)),
    )
    if changed_definitions:
        current = read_uml(folder)
        found["changed"] += [
            f"{name}.{prop}"
            for name, uml_set in sorted(current.items())
            for prop in uml_set.props
            if prop in changed_definitions and f"{name}.{prop}" not in found["changed"]
        ]
    return report | found
