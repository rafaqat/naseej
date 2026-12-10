"""A test-only profile whose walls and slabs were exported as proxies (`reclassified_to_proxy`), scored by score.py."""

from __future__ import annotations

import base64
import json

import pytest

from testdata.make_demo import TEST_PROFILES, write_profile
from tests.test_demo_e2e import post

CATEGORY_RULES = [
    ("rule-walls", "IfcWall", "STANDARD", "^walls$"),
    ("rule-floors", "IfcSlab", "FLOOR", "^floors$"),
]


@pytest.fixture(scope="module")
def proxies(tmp_path_factory):
    profile = TEST_PROFILES[0]
    folder = tmp_path_factory.mktemp("proxies")
    key = write_profile(profile, folder)
    return (folder / f"{profile.name}.ifc").read_bytes(), key


def category_plan(parsed: dict) -> dict:
    operations = []
    for element in parsed["elements"]:
        if not any(p["prop_name"] == "Category" for p in element["properties"]):
            continue
        for rule_id, ifc_class, predefined, pattern in CATEGORY_RULES:
            operations.append(
                {
                    "global_id": element["global_id"],
                    "rule_id": rule_id,
                    "outcome": "classify",
                    "source": {"pset_name": "Identity Data", "prop_name": "Category", "source": "instance"},
                    "targets": [
                        {
                            "kind": "class",
                            "ifc_class": ifc_class,
                            "predefined_type": predefined,
                            "transforms": [{"name": "match", "args": {"pattern": pattern}}],
                        }
                    ],
                }
            )
    return {"programme_code": "DemoProgramme", "operations": operations}


def test_the_profile_records_each_proxy_with_its_true_class(proxies):
    _, key = proxies
    damages = [d for d in key["damages"] if d["type"] == "reclassified_to_proxy"]
    assert sorted((d["expected"]["ifc_class"], d["expected"]["predefined_type"]) for d in damages) == [
        ("IfcSlab", "FLOOR"),
        ("IfcWall", "STANDARD"),
        ("IfcWall", "STANDARD"),
        ("IfcWall", "STANDARD"),
    ]
    assert {d["damaged"]["value"] for d in damages} == {"Walls", "Floors"}


def test_classify_rules_recover_every_proxy_and_score_counts_them(client, proxies):
    content, key = proxies
    answer_key = ("answer_key.json", json.dumps(key).encode())
    parsed = post(client, "/parse", content, "proxies.ifc")
    before = post(client, "/score", content, "proxies.ifc", answer_key=answer_key)
    repaired = post(client, "/repair", content, "proxies.ifc", plan=(None, json.dumps(category_plan(parsed))))
    fixed = base64.b64decode(repaired["file_b64"])
    after = post(client, "/score", fixed, "repaired.ifc", answer_key=answer_key)

    assert parsed["stats"]["proxy_count"] == 6
    assert before["by_damage_type"]["reclassified_to_proxy"] == {"expected": 4, "recovered": 0, "wrong": 0}
    assert after["by_damage_type"]["reclassified_to_proxy"] == {"expected": 4, "recovered": 4, "wrong": 0}
    assert (repaired["stats"]["elements_reclassified"], repaired["stats"]["types_split"]) == (4, 0)
