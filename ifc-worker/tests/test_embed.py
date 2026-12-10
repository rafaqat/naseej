from __future__ import annotations

import math

import pytest

from app.embed import load_model
from app.errors import WorkerError
from tests.conftest import AUTH


@pytest.fixture(scope="module")
def model_ready() -> None:
    try:
        load_model()
    except WorkerError as error:
        pytest.skip(f"embedding model unavailable (offline?): {error.message}")


def cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b, strict=True))


def test_embed_returns_normalised_384_float_vectors_that_rank_by_meaning(client, model_ready):
    texts = [
        "fire resistance rating of a door",
        "FireRating: Fire rating for this object. It is given according to the national fire safety classification.",
        "SensibleCoolingCapacity: Sensible cooling capacity.",
    ]
    response = client.post("/embed", json={"texts": texts}, headers=AUTH)
    body = response.json()
    query, fire, cooling = body["vectors"]
    assert (response.status_code, body["model"], body["dim"]) == (200, "BAAI/bge-small-en-v1.5", 384)
    assert [len(v) for v in body["vectors"]] == [384, 384, 384]
    assert math.isclose(cosine(fire, fire), 1.0, abs_tol=1e-4)
    assert cosine(query, fire) > cosine(query, cooling)


def test_embed_of_no_texts_is_empty(client):
    response = client.post("/embed", json={"texts": []}, headers=AUTH)
    assert response.json() == {"model": "BAAI/bge-small-en-v1.5", "dim": 384, "vectors": []}


@pytest.mark.parametrize("texts", [["x"] * 257, ["x" * 2001]])
def test_embed_rejects_too_many_or_too_long_texts(client, texts):
    response = client.post("/embed", json={"texts": texts}, headers=AUTH)
    assert (response.status_code, response.json()["error"]["code"]) == (422, "INVALID_REQUEST")


def test_embed_needs_the_token(client):
    response = client.post("/embed", json={"texts": ["x"]})
    assert response.status_code == 401
