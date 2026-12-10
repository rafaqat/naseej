from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from testdata.make_demo import PROFILES, write_profile

os.environ.setdefault("IFC_WORKER_TOKEN", "dev-worker-token")
AUTH = {"Authorization": "Bearer dev-worker-token"}
IDS_PATH = Path(__file__).resolve().parents[2] / "data" / "ids" / "demo_programme.ids"


@dataclass(frozen=True)
class Sample:
    name: str
    path: Path
    answer_key: dict


@pytest.fixture(scope="session")
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture(scope="session")
def samples(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Sample]:
    folder = tmp_path_factory.mktemp("samples")
    built = {}
    for profile in PROFILES:
        key = write_profile(profile, folder)
        built[profile.name] = Sample(profile.name, folder / f"{profile.name}.ifc", key)
    return built
