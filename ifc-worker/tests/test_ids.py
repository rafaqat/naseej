from ifctester import ids

from tests.conftest import IDS_PATH


def test_demo_programme_ids_is_valid_ids_1_0_with_the_six_demo_rules():
    specs = ids.open(str(IDS_PATH), validate=True)
    assert [s.name for s in specs.specifications] == [
        "Doors have a fire rating",
        "Doors have overall dimensions",
        "External walls are declared",
        "Slabs declare load bearing",
        "AC units declare cooling capacity",
        "No unclassified equipment proxies",
    ]
    assert specs.info["title"] == "Demo programme rules"


def test_baseline_hygiene_rules_are_valid_ids_and_score_the_demo_model(samples):
    from pathlib import Path

    from ifctester import ids

    from app.validate import validate_file

    path = Path(__file__).resolve().parents[2] / "data" / "ids" / "baseline_hygiene.ids"
    assert len(ids.open(str(path), validate=True).specifications) == 14
    result = validate_file(str(samples["contractor_a"].path), str(path))
    failing = sorted(s["name"] for s in result["specifications"] if not s["status"])
    assert failing == ["Elements have a material", "Elements have descriptions"]
    assert (result["passed"], result["failed"]) == (142, 44)
