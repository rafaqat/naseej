# Naseej: working rules

Read `SPEC.md` for the product. Read `docs/contracts.md` and `backend/openapi.yaml` before you change data that crosses a process boundary. Change the contract first, then both sides in the same commit.

- Build order: skeleton and scripts → reference index → test-data generator → pipeline steps 1–2 → 3–4 → 5 → 6–7 → screens 1–4 → screens 5–6.
- Run `make test` and `make lint` before every commit. Keep `make.ps1` in step with `Makefile` (both call `scripts/tasks.py`).
- Say why in the commit message when you add a package. Never use `web-ifc-three`, `web-ifc-viewer` or `openbim-components`.
- The reference index is generated data. Change the builder (`ifc-worker/reference/`), never the JSON. Never commit buildingSMART-derived data files.
- Never auto-approve a safety-critical mapping. Never describe output as code compliant.
- Every user-facing string goes through i18n (`en` and `ar`). No hard-coded UI text. No physical left/right CSS: use logical properties.
- If a choice in the spec is wrong in practice, make the smallest change that keeps the behaviour, and record it in `docs/decisions.md`.
- `uv` commands in `ifc-worker/` only. A stray `pyproject.toml` above the repo can capture `uv`; the worker's own `pyproject.toml` prevents this.
