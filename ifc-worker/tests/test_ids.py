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
