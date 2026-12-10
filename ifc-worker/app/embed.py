"""Local text embeddings (`POST /embed`, `embeddings.json`): fastembed runs the ONNX model on this machine."""

from __future__ import annotations

from collections.abc import Sequence

from app.errors import WorkerError
from app.reference_files import model_cache_dir

MODEL = "BAAI/bge-small-en-v1.5"
DIM = 384
MAX_TEXTS = 256
MAX_CHARS = 2000


def load_model(local_only: bool = False):
    from fastembed import TextEmbedding

    try:
        return TextEmbedding(model_name=MODEL, cache_dir=str(model_cache_dir()), local_files_only=local_only)
    except Exception as error:  # noqa: BLE001 - download and ONNX failures surface as many types
        raise WorkerError(
            503, "MODEL_UNAVAILABLE", f"cannot load {MODEL} from {model_cache_dir()}: {error}"
        ) from None


def embed_texts(texts: Sequence[str], batch_size: int = 64) -> list[list[float]]:
    if not texts:
        return []
    model = load_model()
    return [
        [round(float(x), 6) for x in vector] for vector in model.embed(list(texts), batch_size=batch_size)
    ]


def embed_response(texts: list[str]) -> dict:
    return {"model": MODEL, "dim": DIM, "vectors": embed_texts(texts)}
