"""Score a repaired model against an answer key: recall and precision per damage type.

Recall counts recovered values over every damage with something to recover (`expected.kind` other than
`none`). A value present with a different value, or a class changed to the wrong class, counts as wrong
and lowers precision.

CLI: `python -m testdata.score <repaired.ifc> <answer_key.json>`.
"""

from __future__ import annotations

import json
import math
import sys
from collections.abc import Callable
from typing import Any, Literal

import ifcopenshell
import ifcopenshell.util.element as element_util

from app.ifc_read import open_ifc, predefined_type

Verdict = Literal["recovered", "wrong", "missing"]


def same(actual: Any, expected: Any) -> bool:
    if isinstance(actual, list | tuple):
        actual = actual[0] if len(actual) == 1 else "; ".join(str(a) for a in actual)
    if isinstance(expected, bool) or isinstance(actual, bool):
        return actual is expected
    if isinstance(expected, int | float) and isinstance(actual, int | float):
        return math.isclose(actual, expected, rel_tol=1e-6, abs_tol=1e-9)
    return actual == expected


def _compare(actual: Any, expected: Any) -> Verdict:
    if actual is None:
        return "missing"
    return "recovered" if same(actual, expected) else "wrong"


def _property(element: ifcopenshell.entity_instance, expected: dict, _: dict) -> Verdict:
    return _compare(
        element_util.get_pset(element, expected["pset_name"], expected["prop_name"]), expected["value"]
    )


def _attribute(element: ifcopenshell.entity_instance, expected: dict, _: dict) -> Verdict:
    return _compare(getattr(element, expected["attribute_name"], None), expected["value"])


def _class(element: ifcopenshell.entity_instance, expected: dict, damaged: dict) -> Verdict:
    actual = (element.is_a(), predefined_type(element, element_util.get_type(element)))
    if actual == (expected["ifc_class"], expected.get("predefined_type")):
        return "recovered"
    return "missing" if actual[0] == (damaged or {}).get("ifc_class") else "wrong"


CHECKS: dict[str, Callable[[ifcopenshell.entity_instance, dict, dict], Verdict]] = {
    "property": _property,
    "attribute": _attribute,
    "class": _class,
}


def _ratio(numerator: int, denominator: int) -> float:
    return round(numerator / denominator, 3) if denominator else 1.0


def score_model(model: ifcopenshell.file, answer_key: dict[str, Any]) -> dict[str, Any]:
    by_type: dict[str, dict[str, int]] = {}
    for damage in answer_key["damages"]:
        expected = damage["expected"]
        check = CHECKS.get(expected["kind"])
        if check is None:
            continue
        try:
            element = model.by_guid(damage["global_id"])
        except RuntimeError:
            element = None
        verdict = check(element, expected, damage.get("damaged") or {}) if element is not None else "missing"
        counts = by_type.setdefault(damage["type"], {"expected": 0, "recovered": 0, "wrong": 0})
        counts["expected"] += 1
        if verdict != "missing":
            counts[verdict] += 1
    expected_total = sum(c["expected"] for c in by_type.values())
    recovered = sum(c["recovered"] for c in by_type.values())
    wrong = sum(c["wrong"] for c in by_type.values())
    return {
        "recall": _ratio(recovered, expected_total),
        "precision": _ratio(recovered, recovered + wrong),
        "by_damage_type": by_type,
    }


def score_file(ifc_path: str, answer_key: dict[str, Any]) -> dict[str, Any]:
    return score_model(open_ifc(ifc_path), answer_key)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("usage: python -m testdata.score <repaired.ifc> <answer_key.json>")
    with open(sys.argv[2], encoding="utf-8") as handle:
        print(json.dumps(score_file(sys.argv[1], json.load(handle)), indent=2))
