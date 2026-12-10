"""Write the demo models (docs/demo-fixtures.md): `python -m testdata.make_demo`."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from testdata.damage import damage_model
from testdata.make_clean import Counts, Layout, build_clean

SAMPLES = Path(__file__).resolve().parents[2] / "data" / "samples"


@dataclass(frozen=True)
class Profile:
    name: str
    seed: int
    layout: Layout
    counts: Counts
    proxy_classes: tuple[str, ...] = ()


PROFILES = (
    Profile(
        "contractor_a",
        101,
        Layout("Al Bina Villa", "Block A", 16.0, 10.0),
        Counts(walls=8, doors=6, slabs=2, ac_units=4, planters=2),
    ),
    Profile(
        "contractor_b",
        202,
        Layout("Gulf MEP Annex", "Block B", 12.0, 8.0),
        Counts(walls=6, doors=4, slabs=1, ac_units=3, planters=1),
    ),
)


# Test-only profiles: `make demo-data` does not write them.
TEST_PROFILES = (
    Profile(
        "reclassified_proxies",
        303,
        Layout("Proxy Export Test", "Block P", 12.0, 8.0),
        Counts(walls=6, doors=2, slabs=2, ac_units=1, planters=1),
        proxy_classes=("IfcWall", "IfcSlab"),
    ),
)


def write_profile(profile: Profile, out_dir: Path) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    clean_name = f"{profile.name}.clean.ifc"
    damaged_name = f"{profile.name}.ifc"
    model = build_clean(profile.layout, profile.counts, profile.seed, clean_name)
    model.write(str(out_dir / clean_name))
    model.header.file_name.name = damaged_name
    answer_key = damage_model(model, profile.seed, profile.name, clean_name, profile.proxy_classes)
    model.write(str(out_dir / damaged_name))
    key_path = out_dir / f"{profile.name}.answer_key.json"
    key_path.write_text(json.dumps(answer_key, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return answer_key


def main() -> None:
    for profile in PROFILES:
        key = write_profile(profile, SAMPLES)
        scored = sum(1 for d in key["damages"] if d["expected"]["kind"] != "none")
        print(
            f"{profile.name}: {SAMPLES / (profile.name + '.ifc')} ({len(key['damages'])} damages, {scored} scored)"
        )


if __name__ == "__main__":
    main()
