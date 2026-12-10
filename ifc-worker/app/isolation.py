"""Run IfcOpenShell work in a child process, so a malformed file cannot take the service down."""

from __future__ import annotations

import multiprocessing
import os
from collections.abc import Callable
from typing import Any

from app.errors import WorkerError

_METHOD = "forkserver" if "forkserver" in multiprocessing.get_all_start_methods() else "spawn"
_CONTEXT = multiprocessing.get_context(_METHOD)
_SPAWN = multiprocessing.get_context("spawn")
if _METHOD == "forkserver":
    _CONTEXT.set_forkserver_preload(
        ["ifcopenshell", "app.ifc_read", "app.repair", "app.validate", "app.ids_tools", "testdata.score"]
    )


def timeout_s() -> float:
    return float(os.environ.get("WORKER_TIMEOUT_S", "120"))


def _child(conn: Any, fn: Callable[..., Any], args: tuple[Any, ...]) -> None:
    try:
        conn.send(("ok", fn(*args)))
    except WorkerError as error:
        conn.send(("error", (error.status, error.code, error.message)))
    except Exception as error:  # noqa: BLE001 - every failure must reach the parent as an error value
        conn.send(("error", (500, "INTERNAL_ERROR", f"{type(error).__name__}: {error}")))
    finally:
        conn.close()


def run_isolated(fn: Callable[..., Any], *args: Any) -> Any:
    """Call `fn(*args)` in a fresh child process and return its result, or raise `WorkerError`."""
    return _run(_CONTEXT, fn, args)


def run_spawned(fn: Callable[..., Any], *args: Any) -> Any:
    """`run_isolated` in a new interpreter: ONNX Runtime crashes in a child forked on macOS."""
    return _run(_SPAWN, fn, args)


def _run(context: Any, fn: Callable[..., Any], args: tuple[Any, ...]) -> Any:
    limit = timeout_s()
    receiver, sender = context.Pipe(duplex=False)
    process = context.Process(target=_child, args=(sender, fn, args), daemon=True)
    process.start()
    sender.close()
    try:
        if not receiver.poll(limit):
            raise WorkerError(504, "TIMEOUT", f"processing took longer than {limit:g} s")
        try:
            status, payload = receiver.recv()
        except EOFError:
            process.join(5)
            raise WorkerError(
                422, "WORKER_CRASHED", f"the IFC process stopped with exit code {process.exitcode}"
            ) from None
    finally:
        receiver.close()
        if process.is_alive():
            process.kill()
        process.join(5)
    if status == "ok":
        return payload
    raise WorkerError(*payload)
