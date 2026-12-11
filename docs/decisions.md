# Decisions

Changes from `SPEC.md`, and choices the spec left open. Newest last.

## 2026-12-10: Concept URIs use our own `ifc4x3:` scheme

bSDD has no URI for a (pset, property) pair, so a bSDD URI cannot be the unique key for property concepts (SPEC §6 asks for both). `Concept.uri` uses `ifc4x3:<Pset>.<Prop>`, `ifc4x3:<Class>`, `ifc4x3:<Class>/<TYPE>` and `ifc4x3:<Class>.<Attribute>`. The bSDD URI is a separate nullable `bsdd_uri` column. See `docs/contracts.md` §1.

## 2026-12-10: No embeddings in the MVP (superseded below by "Local embeddings")

SPEC §6 and §8 ask for vector similarity on definitions. Claude has no embeddings API, and adding a second AI vendor is out of scope for the demo. Candidate ranking uses `pg_trgm` similarity on names plus Postgres full-text rank on definitions. Postgres still runs the `pgvector` image, so an embedding column can be added later without changing the database image.

## 2026-12-10: Transforms are chains, and the worker owns them

SPEC §7c lists `split(pattern, [targets])`. We model each target with its own transform chain (`split` with a regex group, then `parse_number`), so one field splits into several targets with no special case. The worker implements the closed list once. Rails gets sample previews from a new worker endpoint, `POST /preview`, instead of re-implementing transforms in Ruby.

## 2026-12-10: Two extra worker endpoints

`POST /preview` (transform previews for the review screen) and `POST /score` (recall against an answer key, for the scorecard). SPEC §9 lists only parse, repair, validate and health.

## 2026-12-10: `/repair` returns the file as base64 in JSON

The repair response needs both the new file and a per-element report of what changed. Base64 in one JSON body is the simplest shape that works across Docker and a native Rails process. It costs about 33 % more bytes, which is acceptable up to the 200 MB upload limit. Revisit with a shared volume or object storage if large files become slow.

## 2026-12-10: One Python task runner instead of foreman and Start-Job

`Makefile` and `make.ps1` both call `scripts/tasks.py` (standard library only). `make dev` supervises Rails, Solid Queue and Vite itself and stops all three on one Ctrl-C, on macOS and Windows. This removes the foreman/overmind dependency named in SPEC §12 and keeps the two wrappers identical by construction.

## 2026-12-10: Postgres on host port 5433

The Docker Postgres maps to host port 5433 (`POSTGRES_PORT`), so it does not clash with a local Postgres on 5432.

## 2026-12-10: Optional answer key on upload

SPEC §15.5 wants recall from `score.py` on the scorecard. `POST /programmes/:id/uploads` accepts an optional `answer_key` file. When present, Rails asks the worker's `/score` for recall and precision. Real files have no answer key, and the scorecard labels them as real-file results.

## 2026-12-10: Windows CI cannot start the Linux containers

SPEC §12 asks CI to run `./make.ps1 setup; ./make.ps1 test` on `windows-latest`. GitHub's Windows runners run only Windows containers, so the `pgvector/pgvector` and worker images cannot start there, and `setup` fails at `docker compose`. The Windows job stays in `ci.yml` to keep the wrappers honest, but it needs a self-hosted Windows runner with Docker Desktop (Linux containers) or WSL2 to pass. Actions are pinned to commit SHAs.

## 2026-12-10: TypeScript pinned to 6.0

The Vite scaffold installed TypeScript 7.0, which has no JavaScript API. typescript-eslint needs `typescript <6.1` and openapi-typescript needs the TypeScript API to generate `src/api/schema.d.ts`. The front end pins `typescript ~6.0.3`, with an `overrides` entry for openapi-typescript's `^5` peer range. Revisit when both tools support TypeScript 7.

## 2026-12-10: Viewer logo hidden, Tailwind palette cleared

That Open's viewer draws a lime-green logo by default; `world.renderer.showLogo = false` removes it (SPEC §11 allows no green). Tailwind's default colour palette is cleared, so only ink, red and greys exist and a green utility class produces no CSS.

## 2026-12-10: Classify reclassifies the whole type (superseded below by "Per-element classify")

`ifcopenshell.api.root.reassign_class` on one occurrence also reclassifies its type object and every other occurrence of that type. A `classify` rule therefore acts per type, not per element. The demo keeps AC units and planters on separate types, so the `match` guard still separates them. A real file that puts AC units and planters under one proxy type would reclassify both; fixing that needs a split of the type first, which is out of MVP scope.

## 2026-12-10: Worker error codes beyond the contract

The worker adds `UNAUTHORIZED` (401), `INVALID_IFC`, `WORKER_CRASHED`, `INVALID_TRANSFORM`, `INVALID_PLAN`, `INVALID_REQUEST`, `INVALID_ANSWER_KEY` (422), `TIMEOUT` (504) and `INTERNAL_ERROR` (500), all in the `{"error":{"code","message"}}` shape.

## 2026-12-10: Backend pipeline choices

- Library matching and AI proposals run in one `MapJob` (status `mapping`). Matching is cheap to repeat, and reusing pending rules makes a retry safe.
- The confidence floor (0.5) turns only the rank-1 proposal into `no_match`. Lower-ranked alternatives stay visible, so the review screen can offer them.
- AI rules get `source_manufacturer = nil`, and `applies_to_ifc_class` is the group's class only when the group has one class.
- Unit checks: both units of a `unit` step must be in one family; `from` must equal `source_unit` when the file states one; the `to` family must equal the concept's `unit_kind`. A failed check makes the proposal `no_match`. Values stay in project units (millimetre in the demo).
- `enum_map` outputs must be in the concept's `allowed_values`.
- A `no_match` rule blocks its upload until an engineer rejects or corrects it; approving it returns 422.
- Score = after-repair IDS pass rate × 100, minus 10 per unmapped safety-critical field. With no active rule set, the base is the share of mapped fields.
- `recovered_props` counts repaired property values and excludes `classify`; `auto_recovered_props` counts those whose rule was approved before the upload was created.
- Solid Queue uses the primary database in every environment, so `bin/jobs` needs one database.
- The session cookie is httponly and SameSite=Lax. There is no CSRF token, because the SPA is same-origin through the Vite proxy.
- Tests abort unless the database name starts with `naseej_test`, after a test run once loaded fixtures into the development database.
- (Superseded: `POST /mapping_rules/:id/promote` now exists, see "Batch 2 backend choices".) No endpoint yet promotes a rule to cross-programme (`programme_id` null).

## 2026-12-10: CI runs Docker on Linux, native Postgres on macOS and Windows

The first CI run failed on both jobs. GitHub's macOS runners have Docker without the Compose plugin, and its Windows runners cannot pull Linux images. CI now has three jobs. `linux` runs the full Docker path (`make setup`, `make test`, `make lint`). `macos` and `windows` set `NASEEJ_SERVICES=native`: a Postgres installed on the runner (Homebrew `postgresql@17` with `pgvector`; the Windows image's own PostgreSQL with pgvector built by `nmake`), and the task runner skips Docker. `make dev` in native mode starts the worker with `uv`, so developers without Docker can also run the stack.

## 2026-12-10: Pillow 13.0.0 kept despite the Brotli advisory

Semgrep flagged Pillow 13.0.0 (pulled in by `fastembed`) for the Brotli decoder out-of-bounds write. 13.0.0 is the newest Pillow on PyPI, so no fixed version exists yet. Pillow uses Brotli to read WOFF2 fonts. The worker embeds text only and never opens fonts or images, so attacker data cannot reach the decoder. Upgrade Pillow when a fixed release ships.

## 2026-12-10: Local embeddings for candidate ranking

Supersedes "No embeddings in the MVP". The worker embeds text locally with fastembed and `BAAI/bge-small-en-v1.5` (384 dimensions, ONNX), so no text leaves the machine and no second AI vendor is needed. `make reference` writes `embeddings.json` for every concept definition; `reference:load` stores them in `concepts.embedding vector(384)` (pgvector, `neighbor` gem). Candidate ranking adds cosine similarity to the trigram and full-text score. With no vectors, or when the worker's `/embed` fails, ranking falls back to the lexical score. There is no vector index: the blended score over a class-filtered set cannot use an approximate index, and 6,288 concepts are fast enough without one.

## 2026-12-10: Batch 2 backend choices

- Deleting a user keeps their name on uploads and approvals (`uploaded_by_name`, `approved_by_name`); the foreign keys become null.
- A programme code cannot change once uploads or extension concepts use it, because `CPset_<code>` is written into repaired files and extension URIs.
- `promote` refuses proposed, safety-critical and already-global rules, and rules that target programme extensions (an extension belongs to one programme). Promoting supersedes an older global rule with the same source key.
- Every IDS file is checked against `ids.xsd` by the worker before it is saved. If the worker is down, the upload returns 503 and nothing is saved.
- The Claude drafter writes property and attribute requirements only. The worker's `/ids/build` also accepts entity and classification facets, so the drafter can be widened later.
- Worker errors map to 503 `worker_unavailable` (unreachable), the worker's own 422 code, or 502 `worker_error`.

## 2026-12-10: Windows CI is still red (open)

On `windows-latest`, setup, `bundle install`, `npm ci`, `uv sync` and the pgvector `nmake` build all succeed, and `psql` can create the role. Then `bin/rails db:prepare` fails with "server closed the connection unexpectedly", and the failure diagnostics show the `postgresql-x64-17` service as **Stopped**: the server process exits when Rails connects. Disabling GSSAPI and SSL negotiation did not help. The next things to try: read the current server log (the step printed only the image's November log), start Postgres with `pg_ctl` instead of the service, or skip the pgvector build to see whether the new `vector.dll` is what makes the server exit. macOS (native Postgres) and Linux (Docker) are green, so the code itself runs on both.

## 2026-12-10: Per-element classify

Supersedes "Classify reclassifies the whole type". When the elements to reclassify share a type with elements that stay, the worker copies the type, moves the matched elements to the copy, and reclassifies only the copy and its elements (`stats.types_split`). The copy shares the original's representation maps. A class target that does not exist in the file's schema (for example `IfcUnitaryEquipment` in IFC2X3) is skipped and reported, not a 500.

## 2026-12-10: Batch 2 worker choices

- IFC4.x-development is compared against its default branch `ifc4.3-main` (override with `IFC4X_DEV_LATEST_REF`). Its `master` branch is an old layout with no `.uml` files or ObjectTyping.csv. The first build pins the latest commit, so the change report starts empty; `--update-ifc4x` moves the pin.
- IfcOpenShell 0.9 opens only `IFC4X3_ADD2`. A file labelled with an older 4.3 identifier (`IFC4X3_RC4`, `IFC4X3`, `IFC4X3_ADD1`) is read through a relabelled temporary copy, with a warning; `schema_check.file_schema` keeps the file's own label.
- `/ids/build` also rejects a predefined type the entity lacks, an attribute the entity lacks, and a value type that does not match the template. Any `CPset_*` set is accepted unchecked, because programme extensions live there.
- Uploaded and drafted IDS XML goes through `defusedxml` (no DTD, entities or external references) before ifctester reads it; such a file returns 422 `UNSAFE_XML`. The reference builder parses only pinned buildingSMART files and keeps the standard parsers.
- `/embed` runs in a freshly spawned interpreter, because ONNX Runtime crashed (exit -11) in a forked child on macOS.
- Embedding text is `"<Prop> (<Pset>): <definition>"` for properties and `"<Entity>: <definition>"` for entities. 4,287 concepts have vectors.
- bSDD: 2,592 names confirmed and 220 not found; only confirmed names get a `bsdd_uri`.
- The profiler counts `BaseQuantities` as standard, and `make corpus` also profiles every `.ifc` under `data/corpus/manual/`.

## 2026-12-11: Baseline model hygiene rules

Every upload is also checked against `data/ids/baseline_hygiene.ids`: 14 basic data-quality rules (names on project, site, building, storeys, spaces, elements and types; descriptions; containment in storey, building, site and project; materials; no `NOTDEFINED` predefined types). The rule list is adapted from opensource-construction/model-checker (Apache-2.0); the IDS is our own, generated by `scripts/make_baseline_ids.py`. IDS entity facets match exact names, so "all elements" is an explicit list of 20 element classes. The baseline is a separate rule set (`kind: baseline`) with its own "model hygiene" pass rate on the scorecard. It does not change the score, because repair does not invent names, descriptions or materials, so the hygiene rate is the same before and after repair. On the demo models it is 0.77 (contractor B: 100 of 130 checks; no descriptions or materials); on the KIT Archicad house 0.87. The "issues" element filter and the failing status mean programme failures only; each element result carries its rule set kind so hygiene findings can be labelled separately.

## 2026-12-11: The viewer uses That Open's components for selection, picking and tools

SPEC §4 names `@thatopen/components` plus `-front`; the first build used only the core. Now `@thatopen/components-front ~3.6.2` provides `Highlighter`, `Outliner` and `PostproductionRenderer`; core `Raycasters`, `Classifier`, `Hider`, `Clipper` and `camera.fitToItems` drive picking, class filters, isolate, section planes and fit. Status colours (repaired, failing, passing) are Highlighter styles, because every Highlighter update clears colours set with `setColor`. A selection draws an ink fill and a red outline and no longer dims other elements; the Isolate tool replaces the dimming. The click handler stays ours, so React state owns the selection and the scene only shows it. The viewer chunk grew by 115 kB gzip.
