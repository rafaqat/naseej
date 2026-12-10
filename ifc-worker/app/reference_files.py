"""Where the generated reference files live, for the worker and for `reference.build_index`.

`NASEEJ_REFERENCE_DIR` overrides the default `<repo>/data/reference` (the Docker image sets it).
"""

from __future__ import annotations

import os
from pathlib import Path

OFFICIAL_SCHEMA = "IFC4X3_ADD2"


def reference_dir() -> Path:
    default = Path(__file__).resolve().parents[2] / "data" / "reference"
    return Path(os.environ.get("NASEEJ_REFERENCE_DIR") or default)


def cache_dir() -> Path:
    return reference_dir() / "cache"


def official_exp_path() -> Path:
    """The release EXPRESS file, `IFC4X3_ADD2.exp` from buildingSMART/Standards-builds."""
    return cache_dir() / f"{OFFICIAL_SCHEMA}.exp"


def model_cache_dir() -> Path:
    """Where fastembed keeps the embedding model (`FASTEMBED_CACHE_PATH` wins)."""
    return Path(os.environ.get("FASTEMBED_CACHE_PATH") or cache_dir() / "fastembed")
