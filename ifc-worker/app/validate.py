"""Check an IFC file against an IDS file with ifctester (`POST /validate`, docs/contracts.md §5)."""

from __future__ import annotations

import base64
import json
import tempfile
from pathlib import Path
from typing import Any

from ifctester import ids, reporter

from app.errors import WorkerError
from app.ifc_read import open_ifc
from app.safe_xml import require_safe_xml


def load_ids(path: str) -> ids.Ids:
    require_safe_xml(Path(path))
    try:
        return ids.open(path, validate=True)
    except Exception as error:  # noqa: BLE001 - xmlschema and ifctester raise many types for one cause
        raise WorkerError(422, "INVALID_IDS", f"not a valid IDS 1.0 file: {str(error)[:500]}") from None


def summarise(specification: ids.Specification) -> dict[str, Any]:
    failures: dict[int, dict[str, Any]] = {}
    for requirement in specification.requirements:
        for failure in requirement.failures:
            element = failure["element"]
            failures.setdefault(
                element.id(),
                {
                    "global_id": getattr(element, "GlobalId", None),
                    "ifc_class": element.is_a(),
                    "reason": failure.get("reason"),
                },
            )
    applicable = len(specification.applicable_entities)
    failed = len(specification.failed_entities)
    return {
        "name": specification.name,
        "status": bool(specification.status),
        "applicable": applicable,
        "passed": applicable - failed,
        "failed": failed,
        "failures": list(failures.values()),
    }


def bcf_b64(specs: ids.Ids) -> str:
    """A BCF 2.1 zip with one topic per failing (requirement, element), from ifctester's BCF reporter."""
    report = reporter.Bcf(specs)
    report.report()
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "issues.bcf"
        report.to_file(str(path))
        return base64.b64encode(path.read_bytes()).decode("ascii")


def validate_file(ifc_path: str, ids_path: str, bcf: bool = False) -> dict[str, Any]:
    specs = load_ids(ids_path)
    model = open_ifc(ifc_path)
    specs.validate(model)
    report = reporter.Json(specs)
    report.report()
    specifications = [summarise(spec) for spec in specs.specifications]
    passed = sum(spec["passed"] for spec in specifications)
    failed = sum(spec["failed"] for spec in specifications)
    result = {
        "passed": passed,
        "failed": failed,
        "pass_rate": round(passed / (passed + failed), 3) if passed + failed else 1.0,
        "specifications": specifications,
        "report": json.loads(report.to_string()),
    }
    if bcf:
        result["bcf_b64"] = bcf_b64(specs)
    return result
