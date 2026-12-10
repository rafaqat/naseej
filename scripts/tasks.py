"""Cross-platform developer tasks for Naseej.

`Makefile` (macOS/Linux) and `make.ps1` (Windows) are thin wrappers around this file, so every target
behaves the same on both. Standard library only: it runs before any project dependency is installed.

Usage: python scripts/tasks.py <target>
"""

from __future__ import annotations

import os
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
WORKER = ROOT / "ifc-worker"
IS_WINDOWS = os.name == "nt"


def load_env() -> dict[str, str]:
    env = dict(os.environ)
    env_file = ROOT / ".env"
    if env_file.exists():
        for raw in env_file.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            env.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    return env


ENV = load_env()


def tool(name: str) -> str:
    """Resolve an executable, including Windows .cmd/.bat shims such as npm.cmd."""
    found = shutil.which(name)
    if not found:
        sys.exit(f"[naseej] missing prerequisite: {name}")
    return found


def run(args: list[str], cwd: Path = ROOT, check: bool = True, env: dict[str, str] | None = None) -> int:
    print(f"[naseej] ({cwd.relative_to(ROOT) if cwd != ROOT else '.'}) {' '.join(args)}", flush=True)
    code = subprocess.call([tool(args[0]), *args[1:]], cwd=cwd, env=env or ENV)
    if check and code != 0:
        sys.exit(code)
    return code


def rails(*args: str, env: dict[str, str] | None = None) -> None:
    run(["ruby", "bin/rails", *args], cwd=BACKEND, env=env)


def worker_py(*args: str) -> None:
    run(["uv", "run", "python", *args], cwd=WORKER)


def compose(*args: str) -> None:
    run(["docker", "compose", *args])


def wait_for_postgres(timeout_s: int = 60) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        code = subprocess.call(
            [tool("docker"), "compose", "exec", "-T", "postgres", "pg_isready", "-U", "naseej"],
            cwd=ROOT,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if code == 0:
            return
        time.sleep(1)
    sys.exit("[naseej] postgres did not become ready")


def native_services() -> bool:
    """NASEEJ_SERVICES=native: Postgres runs outside Docker and `dev` runs the worker with uv (CI, no-Docker hosts)."""
    return ENV.get("NASEEJ_SERVICES", "docker") == "native"


def wait_for_tcp(host: str, port: int, timeout_s: int = 60) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with socket.create_connection((host, port), timeout=2):
                return
        except OSError:
            time.sleep(1)
    sys.exit(f"[naseej] nothing is listening on {host}:{port}")


def services_up() -> None:
    if native_services():
        wait_for_tcp(ENV.get("POSTGRES_HOST", "127.0.0.1"), int(ENV.get("POSTGRES_PORT", "5432")))
        return
    compose("up", "-d", "--build", "postgres", "ifc-worker")
    wait_for_postgres()


# Targets ---------------------------------------------------------------------------------------------


def setup() -> None:
    for name in ("ruby", "bundle", "node", "npm", "uv") + (() if native_services() else ("docker",)):
        tool(name)
    env_file = ROOT / ".env"
    if not env_file.exists():
        shutil.copyfile(ROOT / ".env.example", env_file)
        print("[naseej] created .env from .env.example; set ANTHROPIC_API_KEY there")
    global ENV
    ENV = load_env()
    run(["bundle", "install"], cwd=BACKEND)
    run(["npm", "ci"], cwd=FRONTEND)
    run(["uv", "sync"], cwd=WORKER)
    services_up()
    rails("db:prepare")


def reference() -> None:
    worker_py("-m", "reference.build_index")
    rails("reference:load")


def demo_data() -> None:
    worker_py("-m", "testdata.make_demo")


def corpus() -> None:
    worker_py("-m", "testdata.corpus")


def dev() -> None:
    services_up()
    port = ENV.get("PORT", "3000")
    procs = {
        "rails": ([tool("ruby"), "bin/rails", "server", "-p", port], BACKEND),
        "jobs": ([tool("ruby"), "bin/jobs"], BACKEND),
        "vite": ([tool("npm"), "run", "dev"], FRONTEND),
    }
    if native_services():
        worker_port = ENV.get("IFC_WORKER_PORT", "8001")
        procs["worker"] = ([tool("uv"), "run", "uvicorn", "app.main:app", "--port", worker_port], WORKER)
    flags = subprocess.CREATE_NEW_PROCESS_GROUP if IS_WINDOWS else 0  # type: ignore[attr-defined]
    running = {
        name: subprocess.Popen(cmd, cwd=cwd, env=ENV, creationflags=flags) for name, (cmd, cwd) in procs.items()
    }
    print(f"[naseej] dev running: API http://localhost:{port}  UI http://localhost:5173  (Ctrl-C stops all)", flush=True)

    def stop_all(*_: object) -> None:
        for proc in running.values():
            if proc.poll() is None:
                proc.terminate()
        for proc in running.values():
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
        sys.exit(0)

    signal.signal(signal.SIGINT, stop_all)
    signal.signal(signal.SIGTERM, stop_all)
    while True:
        for name, proc in running.items():
            if proc.poll() is not None:
                print(f"[naseej] {name} exited with {proc.returncode}; stopping the rest", flush=True)
                stop_all()
        time.sleep(1)


def test() -> None:
    test_env = {k: v for k, v in ENV.items() if k != "DATABASE_URL"}
    test_env["RAILS_ENV"] = "test"
    rails("db:prepare", env=test_env)
    rails("test", env=test_env)
    run(["uv", "run", "pytest", "-q"], cwd=WORKER)
    run(["npm", "test"], cwd=FRONTEND)


def e2e() -> None:
    run(["npx", "playwright", "test"], cwd=FRONTEND)


def lint() -> None:
    run(["bundle", "exec", "rubocop"], cwd=BACKEND)
    run(["npm", "run", "lint"], cwd=FRONTEND)
    run(["uv", "run", "ruff", "check", "."], cwd=WORKER)
    run(["uv", "run", "ruff", "format", "--check", "."], cwd=WORKER)


def build() -> None:
    run(["npm", "run", "build"], cwd=FRONTEND)
    run(["docker", "build", "-t", "naseej-ifc-worker", "ifc-worker"])
    run(["docker", "build", "-t", "naseej-backend", "backend"])


def demo() -> None:
    setup()
    rails("db:drop", "db:create", "db:migrate", env={**ENV, "DISABLE_DATABASE_ENVIRONMENT_CHECK": "1"})
    reference()
    rails("db:seed")
    demo_data()
    dev()


def clean() -> None:
    if not native_services():
        compose("down")
    for path in (FRONTEND / "dist", FRONTEND / "test-results", FRONTEND / "playwright-report"):
        shutil.rmtree(path, ignore_errors=True)
    keep = {"contractor_a.ifc", "contractor_b.ifc", "contractor_a.answer_key.json", "contractor_b.answer_key.json"}
    for path in (ROOT / "data" / "samples").glob("*"):
        if path.is_file() and path.name not in keep and path.name != ".gitkeep":
            path.unlink()


TARGETS = {
    "setup": setup,
    "reference": reference,
    "demo-data": demo_data,
    "corpus": corpus,
    "dev": dev,
    "test": test,
    "e2e": e2e,
    "lint": lint,
    "build": build,
    "demo": demo,
    "clean": clean,
}

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in TARGETS:
        sys.exit(f"usage: python scripts/tasks.py <{'|'.join(TARGETS)}>")
    TARGETS[sys.argv[1]]()
