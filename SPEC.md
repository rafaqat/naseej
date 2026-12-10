# SPEC: Naseej (نسيج), a programme compliance layer (hackathon MVP)

Product name: **Naseej** (Arabic نسيج, "fabric"). Use `naseej` for the repository, Docker images and Rails app module (`Naseej::`). Treat it as a working name: two listed Saudi companies already use it, so keep it in one place (`config/brand.yml` and the front end's `src/brand.ts`) so it can be changed in one edit.

**Build a web platform where contractors upload IFC models, an AI proposes how to map their non-standard properties to standard IFC property sets, an engineer approves the mappings, and the approved mappings repair every later upload automatically.** The platform also checks each model against the owner's rules (written as IDS) and scores each contractor. Stack: Rails 8 API, React + TypeScript front end, Three.js viewer through That Open Company's components, and a Python worker running IfcOpenShell. Develop on macOS; every developer command must also work on Windows.

The first deliverable is a working demo for the ConTech Hackathon Riyadh on **Saturday 12 December 2026**: contractor A's model is repaired with live approvals, then contractor B's model with the same equipment is repaired with no human step.

---

## 1. Why this exists

- **Situation.** Mega-projects split delivery across many contractors. Each exports IFC from its own tool (Revit, Archicad, Tekla, Civil 3D) with its own naming.
- **Complication.** Vendor exporters lose or scramble data: elements arrive as `IfcBuildingElementProxy`, predefined types are empty, and data sits in custom property sets the owner's systems can't read. The owner or project management consultant (PMC) finds this late, at handover.
- **Answer.** A hosted layer between contractors and owner that ingests every upload, repairs it using a curated mapping library (AI proposes, human approves, approvals are reused), checks it against the programme's rules, and reports per contractor. Output is always open IFC.

The curated mapping library is the product's core asset. Design every part so approvals are captured, keyed well and reused.

**We do not invent an ontology.** The reference model is IFC 4.3 plus bSDD: every field from any source (IFC custom property sets today, native files later) maps to a concept in that model, or to a clearly marked programme extension when the standard has no home for it. The AI guesses; a human confirms. See §7.

## 2. Scope

### In scope for the MVP (build in this order)

1. IFC upload and parsing.
2. A reference model of IFC 4.3 classes, predefined types, entity attributes and property sets, built from IfcOpenShell's bundled IFC4X3 templates and buildingSMART's published release files (§7b, §7d).
3. AI mapping proposals for unknown properties.
4. An approval screen for engineers.
5. The mapping library, with automatic reuse on later uploads.
6. Writing a repaired IFC file.
7. Programme rules check with IDS, and a scorecard per contractor.
8. A 3D viewer that highlights affected elements and shows properties before and after repair.
9. A test-data generator that builds clean models, damages them the way exporters do, and scores how much the pipeline recovers.

### Out of scope for the MVP

- Native file ingestion (RVT, PLN, Tekla). This is roadmap: a Revit connector through Autodesk's Revit Automation API, and export settings or plug-ins per tool.
- Building-code compliance or certification. "Code-ready data" means property checks only, such as `FireRating` being present. Never label output as code compliant.
- Plain-language to IDS authoring. This is a stretch goal; see §11.
- Multi-tenant billing, single sign-on, mobile.

## 3. Users and roles

| Role | Can do |
|---|---|
| `contractor` | Upload models for their own company; see their own scorecard and issues |
| `engineer` | Review, approve, correct or reject mapping proposals; approve safety-critical mappings |
| `owner` | See all contractors, scorecards and repaired models for the programme; manage rules (IDS files) |
| `admin` | Manage programmes, companies and users |

For the demo, seed one programme, two contractor companies (A and B), one engineer and one owner user.

## 4. Architecture

```
React SPA (Vite, TS) ──HTTP/JSON──▶ Rails 8 API ──enqueue──▶ Solid Queue jobs
   │  Three.js viewer                    │                          │
   │  (@thatopen/components,             │ Postgres 16 + pgvector   │ HTTP
   │   web-ifc)                          │ Active Storage (files)   ▼
   └── loads repaired IFC from API       │                   Python IFC worker (FastAPI)
                                         └── Claude API          IfcOpenShell + ifctester
```

| Part | Choice | Why |
|---|---|---|
| Backend | Rails 8.x API mode, Ruby 3.3+ | Team stack. Use the Rails 8 authentication generator, Solid Queue for jobs, Active Storage for files. |
| Database | PostgreSQL 16 with `pgvector` and `pg_trgm` | Relational data, plus similarity search over property names and definitions when picking AI candidates. |
| IFC processing | Python 3.12 service with FastAPI, `ifcopenshell` and `ifctester` | Rails can't parse IFC. IfcOpenShell is the most complete open IFC toolkit. ifctester validates IFC against IDS and can output JSON and BCF reports. |
| AI | Claude API through the official `anthropic` Ruby gem | Official SDK, needs Ruby 3.2+. Model ID from env, default `claude-sonnet-5-5`. Use structured JSON output. |
| Front end | React 19 + TypeScript + Vite, TanStack Query, React Router, Tailwind | Fast to build, typed API client. |
| 3D viewer | Three.js with `@thatopen/components` (+ `-front`) and `web-ifc` | Do **not** use `web-ifc-three` or `web-ifc-viewer`: both are deprecated. |
| Dev environment | Docker Compose for Postgres and the worker; Rails and Vite run natively on Mac | Same commands on Mac and Windows. |
| Deploy (later) | Kamal to Hetzner | Team standard. Not needed for the demo. |

Check licences before adding packages: IfcOpenShell is LGPL, and the docs say the `@thatopen` v3 packages are MIT. Keep the worker a separate process.

## 5. Repository layout

```
naseej/
  SPEC.md                 this file
  CLAUDE.md               short working rules for Claude Code (see §14)
  Makefile                Mac/Linux developer commands
  make.ps1                Windows equivalents, same target names
  docker-compose.yml      postgres (pgvector image), ifc-worker
  .env.example            all env vars, no secrets
  backend/                Rails 8 API
  frontend/               React + Vite + TS
  ifc-worker/             FastAPI + IfcOpenShell
    app/                  endpoints
    reference/            reference-index builder (§7)
    testdata/             clean/damaged model generator and scorer (§10)
    tests/
  data/
    reference/            REFERENCE_VERSION only; pset_index.json is generated at setup and gitignored (licence, §7d)
    corpus/               corpus manifest (corpus.yml) and profile results; downloaded files are gitignored (§10a)
    ids/                  sample programme rules (IDS files)
    samples/              generated demo IFC files (gitignored except demo set)
```

## 6. Data model (Rails)

Use UUID primary keys. Every table has timestamps.

- **Programme**: `name`, `description`.
- **Company**: `name`, `kind` (contractor | owner | pmc).
- **User**: Rails 8 auth fields, `company_id`, `role`.
- **Upload**: `programme_id`, `company_id`, `uploaded_by_id`, original IFC (Active Storage), `ifc_schema` (IFC2X3 | IFC4 | IFC4X3), `authoring_tool` (from the IFC header), `status` (queued | parsing | mapping | awaiting_review | repairing | checking | done | failed), `error`, repaired IFC (Active Storage), `stats` jsonb.
- **Element**: `upload_id`, `global_id`, `ifc_class`, `predefined_type`, `object_type`, `name`, `type_global_id`, `storey`. Unique on (`upload_id`, `global_id`).
- **PropertyValue**: `element_id`, `pset_name`, `prop_name`, `value` (jsonb), `unit`, `value_type`, `source` (instance | type), `is_standard` (true when the pset/prop pair exists in the reference index).
- **Concept** (the reference model, see §7): `uri` (unique; the bSDD URI for standard concepts, `urn:programme:<programme_id>:<slug>` for extensions), `source` (ifc | bsdd | programme), `kind` (class | predefined_type | attribute | property), `ifc_class` (for class, predefined_type and attribute), `attribute_name` (for entity attributes such as `IfcDoor.OverallWidth`), `predefined_type`, `pset_name` and `prop_name` (for properties), `value_type`, `unit_kind`, `allowed_values` (jsonb), `definition`, `programme_id` (only for programme extensions), `reference_version`. Unique on (`pset_name`, `prop_name`) for standard properties. Embedding column on `definition`.
- **MappingRule** (the library): source key `source_tool`, `source_manufacturer` (nullable), `source_pset`, `source_prop`, `source_unit`, `applies_to_ifc_class` (nullable); `outcome` (see §7c: property | classify | transform | extension | keep); `targets` (jsonb array, one or more of `{concept_id, transform}`, so one field can split into several concepts); `status` (proposed | approved | rejected | superseded), `confidence` (0–1), `rationale`, `safety_critical` (bool), `proposed_by` (ai | user), `approved_by_id`, `approved_at`, `programme_id` (null = reusable across programmes once approved by an admin). Index on the source key columns.
- **MappingProposal**: links an Upload to the MappingRule candidates the AI produced for it, with `rank`, so the review screen can show alternatives.
- **MappingApplication** (audit trail): `upload_id`, `element_id`, `mapping_rule_id`, `before` jsonb, `after` jsonb, `applied_at`.
- **RuleSet**: `programme_id`, `name`, IDS file (Active Storage), `active`.
- **CheckResult**: `upload_id`, `rule_set_id`, `phase` (before_repair | after_repair), `passed`, `failed`, JSON report (Active Storage), BCF (optional).
- **Scorecard**: `upload_id`, `company_id`, `recovered_props`, `unmapped_props`, `reclassified_elements`, `ids_pass_rate_before`, `ids_pass_rate_after`, `score`.

**Library key.** A rule matches a property when `source_pset`, `source_prop` and `source_unit` match, and `source_tool`, `source_manufacturer` and `applies_to_ifc_class` match where they are set. Match from most to least specific.

## 7. Reference model and index (build first)

### 7a. The reference model is IFC + bSDD, not our own ontology

- Every mapping target is a **Concept**. Standard concepts come from IFC 4.3 (classes, predefined types, entity attributes, property sets and properties) and carry their bSDD URI.
- **Key standard properties by (property set, property), never by property name alone.** In the current IFC repo, 32 property names have conflicting value types across property sets, and the bSDD export flattens them to one definition. Store the pset-level type and allowed values on each Concept.
- **Programme extensions** hold requirements the standard has no home for (an owner's asset-tag format, a local code reference). They live in a per-programme namespace, are shown with a "not standard" label everywhere in the UI, and are excluded from IFC-standard scores. Design them so they could later be published as a bSDD dictionary.
- Later bridges (not MVP): Brick for building operations handover, and Uniclass or OmniClass for classification. Add them as extra Concept sources, not a new model.

### 7b. Build the index

The AI and the checks need to know what "standard" means. Build the index from sources that already exist, in this order of preference:

1. **IfcOpenShell's bundled IFC4X3 templates** (primary). `ifcopenshell.util.pset.get_template("IFC4X3")` returns all 760 standard property and quantity set templates with each property's name, measure type, enumeration values, applicable entities (with predefined types) and description. Example: `Pset_UnitaryEquipmentTypeAirConditioningUnit` applies to `IfcUnitaryEquipment/AIRCONDITIONINGUNIT` and contains `SensibleCoolingCapacity` (`IfcPowerMeasure`).
2. **IfcOpenShell's schema API** for entities: `ifcopenshell.ifcopenshell_wrapper.schema_by_name("IFC4X3_ADD2")` gives every entity, its supertypes, its direct attributes and their types, and each `...TypeEnum`. No EXPRESS or UML parsing is needed.
3. **Cross-check against the official release**: `IFC/RELEASE/IFC4_3/HTML/annex-a-psd.zip` in `buildingSMART/Standards-builds` (760 PSD XML files, one per property or quantity set). `make reference` downloads it (sparse checkout from GitHub), compares names, types and applicability with step 1, and fails loudly on any difference.
4. **Fallback only**: parse `schemas/*.uml` in `IFC4.x-development` (`lxml`; ids cross files as `File.uml#id`) if a needed concept is in the development version but not yet in a release.

Steps:

1. `make reference` runs `ifc-worker/reference/build_index.py`, which writes `data/reference/pset_index.json` and `entities.json` (gitignored) and records the IfcOpenShell version and the Standards-builds commit in `REFERENCE_VERSION`.
2. Output one record per (pset, property). **Key by the pair, never by property name alone**: 32 property names have conflicting value types across psets. For example, `ControlType` is an `IfcLabel` in one pset and an enumeration in others.
3. Give every concept a documentation link, `https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/<Name>.htm`, shown in the review screen.
4. Add a bSDD URI only where the concept exists in bSDD. **Do not use the published bSDD export as the source of truth**: in the development build checked on 10 December 2026 (`IFC/DEV/IFC4_3/HTML/bsdd/IFC.json`), only 1,455 of the 2,467 property names in the property sets were present; `SensibleCoolingCapacity` and the whole air-conditioning-unit set were missing.
5. Load into the `concepts` table (classes, predefined types, attributes and properties, with embeddings for definitions) with `bin/rails reference:load`.

Tests: the index contains `Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity` (applicable to `IfcUnitaryEquipment/AIRCONDITIONINGUNIT`) and `Pset_DoorCommon.FireRating`; `ControlType` appears under more than one pset with different types; the cross-check with `annex-a-psd.zip` passes.

### 7c. What a mapping can be (five outcomes)

Every non-standard field gets exactly one outcome. The AI proposes it; a human confirms it.

| Outcome | Meaning | Example |
|---|---|---|
| `property` | Field maps to one standard property, value unchanged apart from a unit conversion | `Cooling_kW_Mfr` (kW) → `Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity` (W), `kW->W` |
| `classify` | Field says what the object **is**, so it sets the element's class or predefined type | `Family: Split AC 35kW` on an `IfcBuildingElementProxy` → `IfcUnitaryEquipment / AIRCONDITIONINGUNIT` |
| `transform` | Value must be converted, normalised or split before it fits | `"60 min"` → `FireRating = "EI60"`; `"900x2100"` → the door's `OverallWidth = 900` and `OverallHeight = 2100` attributes |
| `extension` | No standard home; maps to a programme extension concept, marked not standard | `AssetTag_NEOM` → `urn:programme:…:asset-tag` |
| `keep` | Deliberately left as-is (tool housekeeping, duplicates of data already present) | `Revit Workset`, `Phase Created` |

Transforms are a closed list the worker implements and tests: `unit(from,to)`, `enum_map({...})`, `split(pattern, [targets])`, `parse_number`, `parse_bool`, `trim`. The AI may only choose from this list; free-form code is never generated or run. If no listed transform fits, the outcome is `no_match` and goes to a human.

Confirmation rules:
- **No silent acceptance.** Every rule starts as `proposed`. The only automatic step is reusing a rule a human already approved.
- **When unsure, say so.** The AI returns `no_match` rather than a low-confidence guess below 0.5.
- **Humans check the value, not just the name.** The review screen shows each proposal on 3 real sample values, before and after the transform.
- **Safety-critical targets** (§8) need a named approver, always, including `classify` outcomes that change fire- or structure-related classes.

### 7d. What we reuse from the hackathon's two references

The brief points to buildingSMART's `IFC4.x-development` repo and the IFC 4.3 documentation site. Both feed the platform directly; neither is forked.

| Source | What we reuse | Where it is used |
|---|---|---|
| IFC 4.3 documentation site (`standards.buildingsmart.org`, built into `buildingSMART/Standards-builds`) | `annex-a-psd.zip`: official property set definitions for the release | §7b cross-check of the reference index |
| | `lexical/<Name>.htm` pages for every entity, type, property set and property | Links in the review screen and AI rationale, so an engineer can check a definition in one click |
| | `IFC4X3_ADD2.exp` and `.xsd` | Schema version checks on upload |
| | `IDS/1.0/ids.xsd` | Validate every IDS file we accept or generate (§11, stretch goal) |
| `IFC4.x-development` | `docs/properties/<letter>/<Name>.md` and each set's markdown | Definition text for the AI prompt and the review screen, where IfcOpenShell's description is shorter |
| | `schemas/mvd/GeneralUsage/ObjectTyping.csv` | Which occurrence class pairs with which type class (`IfcDoor` ↔ `IfcDoorType`), so properties on type objects are found and repaired in the right place |
| | Predefined-type enumerations | Candidates for `classify` outcomes |
| | `schemas/*.uml` | Fallback source for concepts not yet in a release (§7b) |
| | Commit history | `make reference` reports what changed between the pinned version and the latest, so a schema update is a reviewed change |
| `IFC4.x-tooling` (the generator behind the site) | Lessons only: its bSDD export keeps the first definition of each property name and drops the rest; we key by (pset, property) to avoid this | §7a, §7b |

**Licence.** `IFC4.x-development`, `IFC4.x-tooling` and the bSDD export are published under Creative Commons Attribution-NoDerivatives 4.0. Use them unmodified and with attribution ("Contains material from buildingSMART International, CC BY-ND 4.0"), link to the originals, generate derived indexes locally at setup rather than committing or redistributing them, and do not publish edited copies of their text. Check this reading with buildingSMART or a lawyer before a commercial launch. IfcOpenShell is LGPL: keep it as a separate, unmodified dependency.

## 8. Processing pipeline

Each step is a Solid Queue job. It updates `Upload.status` and is safe to retry.

1. **Parse.** The Rails job sends the file to the worker, which calls `POST /parse`. The worker opens the file with IfcOpenShell and returns elements, their type objects and every property (instance and type), plus header information. Rails stores Elements and PropertyValues and marks `is_standard`.
2. **Map from the library.** For each non-standard property, look for an approved MappingRule (most specific first). Apply matches automatically and record each as a MappingApplication.
3. **Propose with AI.** For properties with no approved rule, group them by (source pset, source prop, unit). For each group:
   - Pick 10–20 candidates from the reference index. Filter by the element's class and its supertypes. Rank by trigram similarity on names plus vector similarity on definitions.
   - Candidates include class and predefined-type concepts, not only properties, so `classify` outcomes are possible for proxies.
   - Call Claude once per batch of up to 25 groups, with structured JSON output per group: `outcome` (§7c, or `no_match`), `targets` (each a concept URI plus a transform from the allowed list), `confidence`, `rationale`. The server rejects any response that names a concept not in the `concepts` table or a transform not on the list.
   - Store the results as MappingRules with status `proposed`, plus MappingProposals.
   - Never send whole IFC files to the API. Send only names, units, sample values (at most 3) and the element's class.
4. **Review.** The upload waits at `awaiting_review` until an engineer acts. Proposals at confidence ≥ 0.9 that are not safety-critical can be bulk-approved with one click. Safety-critical proposals need individual approval and record who approved them.
5. **Repair.** The worker's `POST /repair` takes the original file plus the approved operations and returns a new IFC with:
   - properties added to the standard psets, with the approved transforms applied
   - elements reclassified where a `classify` rule was approved, using `ifcopenshell.api` (`root.reassign_class`)
   - programme extensions written to a `CPset_<Programme>` property set (never a `Pset_` name, which is reserved for buildingSMART)
   - original custom psets kept, plus a `CPset_ComplianceLayerAudit` on each changed element listing the mapping rule ids applied.
6. **Check.** The worker's `POST /validate` runs ifctester with the programme's active IDS on both the original and the repaired file and returns JSON (BCF optional). Rails stores CheckResults for both phases.
7. **Score.** Compute the Scorecard: recovered properties, unmapped properties, reclassified elements, IDS pass rate before and after. The score is the after pass rate, adjusted down by unmapped safety-critical properties.

**Safety-critical properties.** Keep a list in `config/safety_critical.yml`: any property containing `FireRating`, `FireExit`, `LoadBearing`, `IsExternal`, `HandicapAccessible`, `SmokeStop`, `Combustible`, `SurfaceSpreadOfFlame`, and anything under `Pset_*Common` for doors, walls, slabs and stairs that relates to fire or egress. These can never be auto-approved, even from the library on first use in a new programme. Once approved within a programme, they are reused automatically within that same programme.

**Units.** Always compare units explicitly. A mismatch with no known conversion becomes `no_match`, never a guess.

## 9. API (Rails, JSON, under `/api/v1`)

- `POST /session`, `DELETE /session`
- `GET /programmes`, `GET /programmes/:id`
- `POST /programmes/:id/uploads` (multipart), `GET /uploads/:id` (status, stats), `GET /uploads/:id/file?variant=original|repaired`
- `GET /uploads/:id/elements?filter=changed|issues&page=`, `GET /elements/:id` (properties before and after)
- `GET /review?programme_id=` (proposed rules, grouped), `POST /mapping_rules/:id/approve`, `POST /mapping_rules/:id/reject`, `PATCH /mapping_rules/:id` (correct target), `POST /mapping_rules/bulk_approve`
- `GET /mapping_rules?status=approved` (library browser)
- `GET /programmes/:id/scorecards`, `GET /uploads/:id/check_results`
- `POST /programmes/:id/rule_sets` (upload IDS)

Generate a TypeScript client from an OpenAPI file (`backend/openapi.yaml`, maintained by hand or with `rswag`).

Worker endpoints, internal only and authenticated by a shared token: `POST /parse`, `POST /repair`, `POST /validate`, `GET /health`.

## 10. Test data generator (needed for the demo)

The team has no real contractor models, so generate them from the reference index:

- `ifc-worker/testdata/make_clean.py` builds an IFC 4.3 model with IfcOpenShell: one storey, walls, doors, slabs, and AC units (`IfcUnitaryEquipment` with predefined type `AIRCONDITIONINGUNIT`, because `Pset_UnitaryEquipmentTypeAirConditioningUnit` applies only to that type; `SPLITSYSTEM` has no specific property set), each with realistic values in its standard psets. Optionally reuse geometry from the buildingSMART `IFC4.3.x-sample-models` repo.
- `ifc-worker/testdata/damage.py` turns a clean model into an "exporter-damaged" one using a seeded random profile per contractor, and writes `answer_key.json`. Damage types:
  - move standard properties into custom psets with tool-style names (`Identity Data`, `Other`, `Mechanical`) and renamed properties (`Cooling_kW_Mfr`, `FR_Rating`, `Ext`)
  - change units
  - turn enumeration values into free text
  - merge width and height into one text field (`"900x2100"`)
  - put the class only in a family or type name on a proxy (`Split AC 35kW`)
  - add tool housekeeping fields that should be kept as-is
  - reclassify elements to `IfcBuildingElementProxy` and blank predefined types
  - drop some values entirely.
- `ifc-worker/testdata/score.py` compares a repaired file with the clean original and reports precision and recall per damage type.
- `make demo-data` generates `data/samples/contractor_a.ifc` and `contractor_b.ifc`. They share the same AC unit and door field names, so B's upload is fixed by A's approvals.

## 10a. Real-file test corpus

Generated files prove and score the repair; real exports prove the problem exists. Use both.

**What the public files contain.** A profile of 354 IFC files from four GitHub collections on 10 December 2026 (IfcOpenShell test files, buildingSMART Sample-Test-Files, buildingSMART IFC4.3.x-sample-models, VIKTOR sample models):

- Authoring tools: Revit 127, Tekla 39, SketchUp (BIM_Tools exporter) 30, Archicad 26, others and unknown the rest. Schemas: IFC2X3 237, IFC4 60, IFC4X3 57.
- 110 files carry custom property sets and 91 contain `IfcBuildingElementProxy` elements.
- Only 8 files contain doors, **none** contains `IfcUnitaryEquipment`, and no element name looked like an AC unit. The AC-unit story therefore needs the generated files (§10).
- Custom sets differ sharply by tool, which is exactly what the mapping library must learn:
  - Revit: `Identity Data`, `Dimensions`, `Other`, `Constraints`, `Phasing`, and per-family sets named like `M_Curtain Wall Dbl Glass:...`; typical properties `Family Name`, `Type Name`, `Type Mark`, `OmniClass Number`, `Workset`.
  - Tekla: `Tekla Common`, `Tekla Quantity`, `Tekla Assembly`, `Tekla Reinforcement`; properties `Phase`, `Class`, `Grade`, `Weight`, `Bottom elevation`.
  - Archicad: `ArchiCADProperties`, `AC_Pset_RenovationAndPhasing`, `AC_Pset_Name`, plus German sets (`Türen + Tore + Fenster`).
  - Allplan: `Allplan Attributes` with German properties (`Bezeichnung`, `Einheit`).
  - Others in Norwegian (`Egenskaper`) and Finnish (`Mittatiedot_Ovi`, `Korkeus`): **the AI must map non-English field names**, which matters for Arabic in Saudi programmes.

**Curated files for tests and the demo** (download by `make corpus`):

| File | Source | Why it is useful |
|---|---|---|
| `TestModel_IFC4Add2.ifc` | IfcOpenShell/files | Revit IFC4 export with 25 custom sets and 169 custom properties; doors carry `OmniClass Number` and `Type Mark`; some properties are in Chinese. Best small real file for the mapping screen |
| `sample-models/BuildingBIMModel.ifc` | viktor-platform/ifc-sample-models | Revit IFC4, 5,765 elements: 115 proxies (parking spaces, trees and shrubs, good `keep` and `classify` cases), 100 doors, 486 elements with an undefined predefined type, per-family custom sets. Large: use for performance and the viewer |
| `Allplan 2017 Test Bauteil-Oberflächen.ifc` | IfcOpenShell/files | Third tool, German custom properties |
| `Simple-Scene/Infra-Rail.ifc` in IFC 2x3 and IFC 4.3 folders | buildingSMART/Sample-Test-Files (CC BY 4.0) | Same scene in two schemas: 73 of 77 elements are proxies in IFC 2x3, 1 in IFC 4.3. Shows what `classify` repairs |
| Tekla files (e.g. `394--slab--wrong-subtractions--augmented.ifc`) | IfcOpenShell/files | Tekla custom sets. Note: files marked `augmented` were modified by IfcOpenShell's test suite (they add `ePset_ModelInfo`); treat that set as noise |

Not reachable from the build machine, fetch by hand into `data/corpus/manual/` (gitignored):
- **Molio House** (buildingSMART Denmark): the same building in Revit and Archicad, with IFC from both, updated to test IDS. Registration form; check the terms before showing it publicly. This is the best "two contractors, two tools" comparison.
- **KIT models** (`AC20-FZK-Haus.ifc`, `AC20-Institute-Var-2.ifc`): real Archicad IFC4 exports.
- **buildingsmart-community/Community-Sample-Test-Files**: 172 IFC files stored with Git LFS; on the Mac run `git lfs install && git clone` to get the real files.
- **Autodesk Revit sample projects** (e.g. Snowdon Towers HVAC model, native RVT): for the roadmap's native connector; export to IFC with Revit or the Revit Automation API.

**Tooling for the corpus:**
- `data/corpus/corpus.yml` lists each file: source repo or URL, path, commit or download date, licence, tool, schema, and its role (demo, test, performance).
- `ifc-worker/testdata/profile.py` profiles any IFC file and prints one JSON line: schema, authoring tool (header and `IfcApplication`), element counts by class, proxies, doors, HVAC elements, AC-like names, elements with undefined predefined types, standard vs custom sets, top custom set and property names, and fire-related properties. `make corpus` downloads the curated files (shallow and sparse clones from GitHub only), runs the profiler on all of them and writes `data/corpus/profile.jsonl` and a Markdown summary.
- Real files have no answer key, so score them on: share of custom properties mapped, proxies reclassified, IDS pass rate before and after. Report these separately from the generated-file recall score, and never call them accuracy.
- Never commit or publish repaired copies of files whose licence forbids derivatives (some collections use CC BY-ND); keep them local.

## 11. Front end

Screens, in priority order:

1. **Upload**: drag-and-drop an IFC file, live status steps (parse → map → review → repair → check).
2. **Review queue** (the core screen): grouped proposals showing source field, the outcome type (§7c), proposed target concept with its definition and "standard / extension" label, three sample values shown before and after the transform, confidence bar and AI rationale. Actions: approve, choose an alternative, edit, reject, bulk-approve. Safety-critical rows are marked and need individual approval.
3. **Model view**: Three.js viewer of the repaired IFC beside an issues list. Click an element to see its properties before and after, the mapping rules applied and the IDS results. Colour elements as repaired, still failing or passing; always pair colour with a text label.
4. **Scorecards**: per contractor, IDS pass rate before and after, properties recovered, unmapped items.
5. **Library**: approved rules with approver and date, searchable.
6. **Rules**: upload or replace the programme's IDS file.
7. Stretch goal: **plain language → IDS**. The owner types "every door needs a fire rating"; Claude drafts IDS using ifctester's object model, the worker validates it, and the owner approves it.

Viewer notes: initialise `web-ifc` asynchronously before loading, call `components.dispose()` on unmount, and load IFC from the API as an `ArrayBuffer`.

UI style (matches the pitch deck):
- White working screens, black text (`#111111`), one spot colour, red `#D7141A`, used only for the brand mark, primary actions and safety-critical flags. No green anywhere in the chrome; pass/fail states use black, grey and red, always with a text label or icon.
- Fonts: Inter for Latin, Noto Kufi Arabic for Arabic, both self-hosted.
- Header: the wordmark "NASEEJ" in Inter bold with "نسيج" in red beside it.
- Sign-in and empty states may use the black brand panel with the geometric woven band from the deck cover (an original Sadu-inspired SVG; put it in `src/assets/band.svg`).
- Icons from Lucide. Text at least 14px; contrast ratio at least 4.5:1.

Arabic and English: build the shell bilingual from the start, because Arabic support is one of the pitch's claims. Use `react-i18next` with `en` and `ar` catalogues, set `dir="rtl"` and `lang="ar"` on `<html>` when Arabic is chosen, and use CSS logical properties (`margin-inline-start`, not `margin-left`) so the layout mirrors. The demo runs in English; the language switch in the header must work, and at least the upload, review queue and scorecard screens must be translated. IFC property names, values and code identifiers stay as they are in both languages.

## 12. Developer setup and build (Mac first, Windows supported)

Prerequisites on Mac (Homebrew): Docker Desktop, Ruby 3.3 (through `mise`), Node 22, Python 3.12 (through `uv`), GNU Make. On Windows: Docker Desktop, Ruby (RubyInstaller with DevKit) or WSL2, Node 22, Python 3.12, PowerShell 7. WSL2 is the recommended path on Windows; the native PowerShell path must still work for every command below.

`Makefile` and `make.ps1` expose the **same target names**:

| Target | Does |
|---|---|
| `setup` | Checks prerequisites, copies `.env.example` to `.env`, `bundle install`, `npm ci`, `uv sync` for the worker, starts Docker services, `db:prepare` |
| `reference` | Builds the reference index from IfcOpenShell's templates, cross-checks it against the release `annex-a-psd.zip`, loads it into the database (§7b) |
| `demo-data` | Generates the demo IFC files and answer keys |
| `corpus` | Downloads the curated real files from GitHub, profiles every file in `data/corpus/` (including `manual/`) and writes the summary (§10a) |
| `dev` | Starts the Docker services, then Rails (port 3000), Solid Queue, and Vite (port 5173), with one Ctrl-C to stop all; use `foreman` or `overmind` on Mac, and `Start-Job` processes on Windows |
| `test` | Rails tests, `pytest`, Vitest |
| `e2e` | Playwright: upload contractor A, approve, upload contractor B, assert auto-repair |
| `lint` | RuboCop, ESLint + Prettier check, Ruff |
| `build` | Production build: `vite build`, Rails assets, the worker Docker image, and a Docker image for Rails |
| `demo` | Resets the database, seeds the demo programme and users, runs `reference` and `demo-data`, starts `dev` |
| `clean` | Stops services, removes build output and generated samples |

Rules for the scripts:
- No Bash-only syntax in commands `make.ps1` mirrors. Put shared logic in Ruby or Python scripts under `bin/` and `scripts/`, called by both files.
- Use paths with forward slashes, or join them with the language's path library. Never hard-code `/tmp`.
- `.gitattributes` keeps LF line endings for scripts and Ruby, Python and TypeScript files.
- CI (GitHub Actions): run `make setup && make test` on `macos-latest`, and `./make.ps1 setup; ./make.ps1 test` on `windows-latest`.

Environment variables (`.env.example`): `DATABASE_URL`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` (default `claude-sonnet-5-5`), `IFC_WORKER_URL`, `IFC_WORKER_TOKEN`, `MAX_UPLOAD_MB` (default 200), `REFERENCE_REPO_URL`, `REFERENCE_REPO_REF`. Never commit `.env`. In production, use Rails credentials.

## 13. Quality, security and data handling

- **Tests:** Rails models and jobs (minitest), worker endpoints and generator (pytest, using the generated samples as fixtures), front end (Vitest), and the end-to-end demo path (Playwright). The AI call is wrapped behind an interface with a recorded-response fake for tests.
- **Uploads:** check the extension and the IFC header (`ISO-10303-21`), enforce the size limit, and keep files private (served only through authorised endpoints).
- **Authorisation:** contractors see only their own company's uploads; only engineers approve; every approval is written to the audit trail.
- **AI data:** send only property names, units, up to 3 sample values and the IFC class. Log prompts and responses (without the API key) for review.
- **Worker:** bound to the internal network, shared-token auth, time limits per request, and IFC parsing in a subprocess so one malformed file can't take down the service.
- **Data location:** Saudi government programmes may require data to stay in the Kingdom. Keep storage behind Active Storage so the backend can move; record this as an open question, not a blocker for the demo.

## 14. Notes for Claude Code (also put a short version in `CLAUDE.md`)

- Work in this order: §5 skeleton and §12 scripts → §7 reference index → §10 generator → §8 steps 1–2 → steps 3–4 → step 5 → steps 6–7 → §11 screens 1–4 → §11 screens 5–6. Commit after each step with passing tests.
- Run `make test` and `make lint` before every commit. Keep `make.ps1` in step with `Makefile` in the same commit.
- Don't add a package without saying why in the commit message. Don't use deprecated IFC.js packages (`web-ifc-three`, `web-ifc-viewer`, `openbim-components`).
- Treat the reference index as generated data: change the builder, not the JSON. Never commit buildingSMART-derived data files (§7d licence).
- Never auto-approve safety-critical mappings, and never describe output as code compliant.
- Every user-facing string goes through i18n (`en` and `ar`); no hard-coded UI text, and no physical left/right CSS.
- If a choice in this spec turns out to be wrong in practice (a library API changed, for example), make the smallest change that keeps the behaviour, and note it in `docs/decisions.md`.

## 15. Demo acceptance criteria (Saturday)

1. `make demo` on a clean Mac brings the whole system up in under 10 minutes with no manual steps beyond setting `ANTHROPIC_API_KEY`.
2. Uploading `contractor_a.ifc` shows AI proposals within 60 seconds, including the AC unit's cooling capacity mapped to `SensibleCoolingCapacity` with a unit conversion, and a door fire-rating mapping flagged as safety-critical.
3. Proposals cover all five outcomes in §7c, including one `classify` (AC proxy → `IfcUnitaryEquipment / AIRCONDITIONINGUNIT`) and one `transform` split (`"900x2100"` → width and height). After approvals, the repaired model opens in the viewer with those changes, and the IDS pass rate rises from before to after.
4. Uploading `contractor_b.ifc` repairs the same fields with **no** review step, and the scorecard shows how many properties were recovered automatically.
5. `score.py` reports recall against the answer key, shown on the scorecard as "properties recovered".
6. The same steps work through `./make.ps1 demo` on Windows.
7. Switching the header to العربية mirrors the layout right to left and shows Arabic labels on the upload, review queue and scorecard screens.
8. Uploading the real `TestModel_IFC4Add2.ifc` produces proposals for its Revit custom sets (`Identity Data`, `Dimensions`, `Other`), and the scorecard shows custom properties mapped and IDS pass rate before and after, labelled as a real-file result without an answer key.

## 16. Open questions

- Hackathon rules: is code written before the day allowed? Check with the organisers before relying on this build.
- Which IFC schema the owner requires (IFC4 Reference View or IFC 4.3).
- Who owns the mapping library when it's built from a client's or contractor's data.
- Hosting location for Saudi government programmes.
- The product name: clear "Naseej" with a Saudi trademark lawyer before using it beyond the hackathon.
- Whether to send BCF issues back to contractors in the MVP or later.
- Licences: confirm with buildingSMART how CC BY-ND applies to indexes derived from the IFC documentation; confirm the terms for Molio House, KIT and VIKTOR files before showing them publicly.
