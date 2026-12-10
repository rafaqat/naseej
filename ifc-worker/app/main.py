"""Naseej IFC worker: the internal HTTP API that Rails calls (docs/contracts.md §5)."""

from __future__ import annotations

import base64
import hmac
import json
import os
import shutil
import tempfile
from pathlib import Path
from typing import Annotated, Any

import ifcopenshell
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import FormData, UploadFile

from app.embed import MAX_CHARS, MAX_TEXTS, embed_response
from app.errors import WorkerError
from app.ids_tools import IdsDraft, build_ids, check_ids
from app.ifc_read import parse_file
from app.isolation import run_isolated, run_spawned
from app.repair import Plan, repair_file
from app.transforms import InvalidTransform, UnknownTransform, compile_chain, preview_items
from app.validate import validate_file
from testdata.score import score_file

app = FastAPI(title="Naseej IFC worker", version="0.1.0")


def error_body(code: str, message: str) -> dict[str, Any]:
    return {"error": {"code": code, "message": message}}


@app.exception_handler(WorkerError)
async def worker_error(_: Request, error: WorkerError) -> JSONResponse:
    return JSONResponse(status_code=error.status, content=error_body(error.code, error.message))


@app.exception_handler(RequestValidationError)
async def request_error(_: Request, error: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content=error_body("INVALID_REQUEST", str(error.errors())[:1000]))


MIN_TOKEN_LENGTH = 16


def require_token(request: Request) -> None:
    expected = os.environ.get("IFC_WORKER_TOKEN", "")
    if len(expected) < MIN_TOKEN_LENGTH:
        raise WorkerError(
            503, "NOT_CONFIGURED", f"set IFC_WORKER_TOKEN (at least {MIN_TOKEN_LENGTH} characters)"
        )
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not hmac.compare_digest(token.encode(), expected.encode()):
        raise WorkerError(401, "UNAUTHORIZED", "send Authorization: Bearer <IFC_WORKER_TOKEN>")


Authorised = Annotated[None, Depends(require_token)]


async def read_form(request: Request) -> FormData:
    try:
        return await request.form()
    except Exception as error:  # noqa: BLE001 - starlette raises several parser errors
        raise WorkerError(422, "INVALID_REQUEST", f"expected multipart/form-data: {error}") from None


def save_part(form: FormData, name: str, folder: Path, suffix: str) -> tuple[Path, str | None]:
    part = form.get(name)
    target = folder / f"{name}{suffix}"
    if isinstance(part, UploadFile):
        with target.open("wb") as out:
            shutil.copyfileobj(part.file, out)
        return target, part.filename
    if isinstance(part, str) and part:
        target.write_text(part, encoding="utf-8")
        return target, None
    raise WorkerError(422, "INVALID_REQUEST", f"missing multipart field '{name}'")


async def json_part(form: FormData, name: str) -> Any:
    part = form.get(name)
    raw = await part.read() if isinstance(part, UploadFile) else part
    if not raw:
        raise WorkerError(422, "INVALID_REQUEST", f"missing multipart field '{name}'")
    try:
        return json.loads(raw)
    except ValueError as error:
        raise WorkerError(422, "INVALID_REQUEST", f"field '{name}' is not JSON: {error}") from None


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "ifcopenshell": ifcopenshell.version}


@app.post("/parse")
async def parse(request: Request, _: Authorised) -> dict[str, Any]:
    form = await read_form(request)
    with tempfile.TemporaryDirectory() as folder:
        path, file_name = save_part(form, "file", Path(folder), ".ifc")
        return await run_in_threadpool(run_isolated, parse_file, str(path), file_name)


class PreviewItem(BaseModel):
    id: str
    values: list[Any]
    transforms: list[dict[str, Any]] = Field(default_factory=list)


class PreviewRequest(BaseModel):
    items: list[PreviewItem]


def compile_or_reject(raw: list[dict[str, Any]]) -> Any:
    try:
        return compile_chain(raw)
    except UnknownTransform as error:
        raise WorkerError(422, "UNKNOWN_TRANSFORM", str(error)) from None
    except InvalidTransform as error:
        raise WorkerError(422, "INVALID_TRANSFORM", str(error)) from None


@app.post("/preview")
async def preview(body: PreviewRequest, _: Authorised) -> dict[str, Any]:
    for item in body.items:
        compile_or_reject(item.transforms)
    items = [item.model_dump() for item in body.items]
    return {"items": await run_in_threadpool(run_isolated, preview_items, items)}


@app.post("/repair")
async def repair(request: Request, _: Authorised) -> dict[str, Any]:
    form = await read_form(request)
    try:
        plan = Plan.model_validate(await json_part(form, "plan"))
    except ValidationError as error:
        raise WorkerError(422, "INVALID_PLAN", str(error)[:1000]) from None
    for operation in plan.operations:
        for target in operation.targets:
            compile_or_reject([t.model_dump() for t in target.transforms])
    with tempfile.TemporaryDirectory() as folder:
        path, _name = save_part(form, "file", Path(folder), ".ifc")
        out_path = Path(folder) / "repaired.ifc"
        result = await run_in_threadpool(
            run_isolated, repair_file, str(path), str(out_path), plan.model_dump()
        )
        return {"file_b64": base64.b64encode(out_path.read_bytes()).decode("ascii"), **result}


def form_flag(form: FormData, name: str) -> bool:
    raw = form.get(name)
    if raw is None:
        return False
    if isinstance(raw, str) and raw.strip().lower() in ("true", "false"):
        return raw.strip().lower() == "true"
    raise WorkerError(422, "INVALID_REQUEST", f"field '{name}' must be true or false")


@app.post("/validate")
async def validate(request: Request, _: Authorised) -> dict[str, Any]:
    form = await read_form(request)
    bcf = form_flag(form, "bcf")
    with tempfile.TemporaryDirectory() as folder:
        ifc_path, _name = save_part(form, "file", Path(folder), ".ifc")
        ids_path, _name = save_part(form, "ids", Path(folder), ".ids")
        return await run_in_threadpool(run_isolated, validate_file, str(ifc_path), str(ids_path), bcf)


@app.post("/ids/check")
async def ids_check(request: Request, _: Authorised) -> dict[str, Any]:
    form = await read_form(request)
    with tempfile.TemporaryDirectory() as folder:
        ids_path, _name = save_part(form, "ids", Path(folder), ".ids")
        return await run_in_threadpool(run_isolated, check_ids, str(ids_path))


@app.post("/ids/build")
async def ids_build(draft: IdsDraft, _: Authorised) -> dict[str, Any]:
    return await run_in_threadpool(run_isolated, build_ids, draft.model_dump())


class EmbedRequest(BaseModel):
    texts: list[Annotated[str, Field(max_length=MAX_CHARS)]] = Field(max_length=MAX_TEXTS)


@app.post("/embed")
async def embed(body: EmbedRequest, _: Authorised) -> dict[str, Any]:
    return await run_in_threadpool(run_spawned, embed_response, body.texts)


@app.post("/score")
async def score(request: Request, _: Authorised) -> dict[str, Any]:
    form = await read_form(request)
    answer_key = await json_part(form, "answer_key")
    if not isinstance(answer_key, dict) or not isinstance(answer_key.get("damages"), list):
        raise WorkerError(422, "INVALID_ANSWER_KEY", "answer_key must be an object with a 'damages' list")
    with tempfile.TemporaryDirectory() as folder:
        path, _name = save_part(form, "file", Path(folder), ".ifc")
        return await run_in_threadpool(run_isolated, score_file, str(path), answer_key)
