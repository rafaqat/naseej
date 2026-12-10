# Naseej (نسيج)

A compliance layer for multi-contractor IFC programmes. Contractors upload IFC models. An AI proposes how to map their non-standard properties to IFC 4.3 property sets. An engineer approves. Approved mappings repair every later upload automatically. Each model is checked against the owner's IDS rules, and each contractor gets a scorecard. See `SPEC.md`.

## Run the demo

Prerequisites: Docker Desktop, Ruby 3.3, Node 22, `uv`, and `make` (macOS) or PowerShell 7 (Windows).

```sh
make demo          # Windows: ./make.ps1 demo
```

This installs dependencies, starts Postgres and the IFC worker in Docker, resets the database, builds the reference index, seeds the demo users, generates the demo models, and starts Rails, Solid Queue and Vite. Open http://localhost:5173. Ctrl-C stops everything.

Set `ANTHROPIC_API_KEY` in `.env` for live AI proposals. Without it, a recorded-response proposer answers for the demo fields only, and every other field becomes `no_match`.

Demo path (SPEC §15), also automated by `make e2e`:

1. Sign in as `contractor.a@naseej.test` (password `naseej-demo`). Upload `data/samples/contractor_a.ifc` with `contractor_a.answer_key.json`.
2. Sign in as `engineer@naseej.test`. Bulk-approve, then approve the safety-critical and lower-confidence proposals one by one.
3. Sign in as `contractor.b@naseej.test`. Upload `contractor_b.ifc`. It is repaired with no review step.

## Layout

- `backend/`: Rails 8 API (`openapi.yaml` is the public contract)
- `frontend/`: React + TypeScript + Vite, That Open viewer
- `ifc-worker/`: FastAPI + IfcOpenShell (reference index, test-data generator, parse/repair/validate)
- `docs/contracts.md`: data that crosses process boundaries; `docs/decisions.md`: changes from the spec

Other targets: `setup`, `reference`, `demo-data`, `corpus`, `dev`, `test`, `e2e`, `lint`, `build`, `clean`.

Contains material from buildingSMART International, CC BY-ND 4.0, generated locally at setup and not redistributed.
