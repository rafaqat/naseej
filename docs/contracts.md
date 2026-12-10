# Naseej contracts

This file is the single source of truth for the data that crosses a process boundary:

1. the reference index files (`data/reference/*.json`), written by the worker, read by Rails;
2. the transform chain (the closed list of value transforms);
3. the worker HTTP API (`ifc-worker`, called only by Rails);
4. the source key and the concept URI scheme.

The public Rails API is in `backend/openapi.yaml`. Change a contract here first, then change both sides in the same commit.

## 1. Concept URIs

Every mapping target is a Concept with a stable `uri`. The scheme is ours, because bSDD has no URI for a (pset, property) pair:

| kind | uri | example |
|---|---|---|
| class | `ifc4x3:<IfcClass>` | `ifc4x3:IfcUnitaryEquipment` |
| predefined_type | `ifc4x3:<IfcClass>/<TYPE>` | `ifc4x3:IfcUnitaryEquipment/AIRCONDITIONINGUNIT` |
| attribute | `ifc4x3:<IfcClass>.<Attribute>` | `ifc4x3:IfcDoor.OverallWidth` |
| property | `ifc4x3:<Pset>.<Prop>` | `ifc4x3:Pset_DoorCommon.FireRating` |
| programme extension | `urn:programme:<programme_id>:<slug>` | `urn:programme:7f3c…:asset-tag` |

The bSDD URI, when the concept exists in bSDD, is a separate nullable field `bsdd_uri`.

## 2. Reference index files

`make reference` writes these files. They are generated and gitignored (CC BY-ND, SPEC §7d).

### `data/reference/pset_index.json`

```json
{
  "generated_at": "2026-12-10T12:00:00Z",
  "ifcopenshell_version": "0.9.0",
  "schema": "IFC4X3_ADD2",
  "records": [
    {
      "uri": "ifc4x3:Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity",
      "pset_name": "Pset_UnitaryEquipmentTypeAirConditioningUnit",
      "prop_name": "SensibleCoolingCapacity",
      "set_kind": "pset",
      "value_type": "IfcPowerMeasure",
      "property_kind": "single",
      "unit_kind": "power",
      "si_unit": "W",
      "allowed_values": null,
      "applicable": [
        { "ifc_class": "IfcUnitaryEquipment", "predefined_type": "AIRCONDITIONINGUNIT" },
        { "ifc_class": "IfcUnitaryEquipmentType", "predefined_type": "AIRCONDITIONINGUNIT" }
      ],
      "definition": "Sensible cooling capacity.",
      "doc_url": "https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/SensibleCoolingCapacity.htm",
      "set_doc_url": "https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/Pset_UnitaryEquipmentTypeAirConditioningUnit.htm",
      "bsdd_uri": null
    }
  ]
}
```

- One record per (pset, property). Never key by property name alone.
- `set_kind` is `pset` or `qto`. `property_kind` is `single`, `enumerated`, `bounded`, `list`, `table` or `reference`.
- `allowed_values` is the enumeration list for `enumerated` properties, else `null`.
- `predefined_type` in `applicable` is `null` when the set applies to the whole class.
- `unit_kind` is a lower-case measure family (`length`, `power`, `area`, `volume`, `mass`, `time`, `temperature`, `pressure`, `volumetricflowrate`, …) or `null` for labels, booleans and enumerations. `si_unit` is the SI symbol for that family (`m`, `W`, `m2`, …) or `null`.

### `data/reference/entities.json`

```json
{
  "schema": "IFC4X3_ADD2",
  "entities": [
    {
      "uri": "ifc4x3:IfcDoor",
      "name": "IfcDoor",
      "abstract": false,
      "supertypes": ["IfcBuiltElement", "IfcElement", "IfcProduct", "IfcObject", "IfcObjectDefinition", "IfcRoot"],
      "type_class": "IfcDoorType",
      "predefined_types": ["DOOR", "GATE", "TRAPDOOR", "BOOM_BARRIER", "TURNSTILE", "USERDEFINED", "NOTDEFINED"],
      "attributes": [
        { "uri": "ifc4x3:IfcDoor.OverallHeight", "name": "OverallHeight", "type": "IfcPositiveLengthMeasure", "unit_kind": "length", "optional": true }
      ],
      "definition": "…",
      "doc_url": "https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/IfcDoor.htm",
      "bsdd_uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcDoor"
    }
  ]
}
```

- Only subtypes of `IfcElement` and their type classes go in `entities` (no geometry or resource entities).
- `attributes` lists the entity's own direct attributes whose type is a simple measure, label, text, identifier, boolean or enumeration. Skip entity references.
- `type_class` is the paired type class (`IfcDoor` ↔ `IfcDoorType`), or `null`.

### `data/reference/REFERENCE_VERSION`

Committed. Plain `key=value` lines: `ifcopenshell=0.9.0`, `schema=IFC4X3_ADD2`, `standards_builds_commit=<sha>`, `record_count=<n>`, `entity_count=<n>`.

## 3. Transform chain

A transform is `{ "name": <name>, "args": { … } }`. A target carries a chain: `"transforms": [t1, t2, …]`, applied left to right to the source value. An empty chain copies the value. The AI may choose only these names. The worker implements them in `ifc-worker/app/transforms.py`. Rails never re-implements them; it asks the worker for previews.

| name | args | input → output | example |
|---|---|---|---|
| `trim` | none | string → string, whitespace stripped | `" EI60 "` → `"EI60"` |
| `parse_number` | none | string or number → number; takes the first number in the text, accepts `,` as a decimal mark when no `.` | `"35 kW"` → `35` |
| `parse_bool` | none | string, number or bool → bool; true for `yes`,`y`,`true`,`1`,`ja`,`نعم`; false for `no`,`n`,`false`,`0`,`nein`,`لا` (case-insensitive) | `"Yes"` → `true` |
| `unit` | `from`, `to` | number → number | `{"from":"kW","to":"W"}`: `35` → `35000` |
| `enum_map` | `map` (object), `default` (optional) | string → string; case-insensitive key match after trim | `{"map":{"60 min":"EI60"}}`: `"60 min"` → `"EI60"` |
| `split` | `pattern` (regex), `group` (1-based int) | string → string; the regex group | `{"pattern":"(\\d+)\\s*[xX×*]\\s*(\\d+)","group":1}`: `"900x2100"` → `"900"` |
| `match` | `pattern` (regex, case-insensitive) | any → same value when `str(value)` matches, else an error `no match` | guards a `classify` rule: `{"pattern":"split ac|air ?con"}` passes `"Split AC 35kW"` and rejects `"Planter Box"` |
| `format` | `template` (contains `{}` once) | any → string; numbers with no fractional part print as integers | `{"template":"EI{}"}`: `60.0` → `"EI60"` |

Supported units for `unit`: length `mm, cm, m, km, in, ft`; area `mm2, cm2, m2, ft2`; volume `l, m3, ft3`; mass `g, kg, t, lb`; power `W, kW, MW, BTU/h, TR` (refrigeration ton); time `s, min, h`; temperature `C, K, F`; pressure `Pa, kPa, bar, psi`; flow `l/s, m3/s, m3/h`. A pair across families is an error.

A transform that fails on a value (no number found, no regex match, no map entry and no default) returns an error for that value, never a guess. The repair skips that value and reports it. A `classify` target uses a `match` step so it reclassifies only the elements whose source value names the class.

## 4. Source key

A non-standard field is identified by its source key:

```
source_tool          normalised tool family: revit | archicad | tekla | allplan | civil3d | sketchup | ifcopenshell | other
source_manufacturer  nullable; from Pset_ManufacturerTypeInformation.Manufacturer when present
source_pset          custom pset name, exactly as in the file
source_prop          property name, exactly as in the file
source_unit          explicit unit from the file (IfcPropertySingleValue.Unit or the measure's project unit), or null
applies_to_ifc_class nullable on the rule; the element class on the group
```

Rails normalises `source_tool` from the IFC header (`FILE_NAME` originating system and `IfcApplication.ApplicationFullName`).

## 5. Worker HTTP API

Base URL `IFC_WORKER_URL` (default `http://localhost:8001`). Every request except `GET /health` sends `Authorization: Bearer <IFC_WORKER_TOKEN>`; the worker returns `401` otherwise. Each request has a time limit (`WORKER_TIMEOUT_S`, default 120). IFC parsing runs in a subprocess so a malformed file cannot crash the service. Errors return `{"error": {"code": "...", "message": "..."}}` with status 4xx/5xx.

### `GET /health`

`200 {"status":"ok","ifcopenshell":"0.9.0"}`

### `POST /parse`

Multipart: `file` (the IFC). Response `200`:

```json
{
  "header": {
    "schema": "IFC4X3",
    "schema_identifier": "IFC4X3_ADD2",
    "originating_system": "Autodesk Revit 2025 (ENU)",
    "application": "Revit",
    "authoring_tool": "Autodesk Revit 2025 (ENU)",
    "file_name": "contractor_a.ifc"
  },
  "elements": [
    {
      "global_id": "2O2Fr$t4X7Zf8NOew3FLOH",
      "ifc_class": "IfcBuildingElementProxy",
      "predefined_type": null,
      "object_type": "Split AC 35kW",
      "name": "AC-01",
      "type_global_id": "1kTvXnbbzCWw8lcMd1dR4o",
      "type_class": "IfcBuildingElementProxyType",
      "type_name": "Split AC 35kW",
      "storey": "Level 1",
      "manufacturer": "Gulf Cool",
      "properties": [
        { "pset_name": "Mechanical", "prop_name": "Cooling_kW_Mfr", "value": 35.0, "unit": null, "value_type": "IfcReal", "source": "instance", "set_kind": "pset" },
        { "pset_name": "Identity Data", "prop_name": "Family", "value": "Split AC 35kW", "unit": null, "value_type": "IfcLabel", "source": "type", "set_kind": "pset" }
      ]
    }
  ],
  "stats": { "element_count": 42, "type_count": 9, "property_count": 512, "proxy_count": 6 }
}
```

- `schema` is one of `IFC2X3`, `IFC4`, `IFC4X3`. Any other schema returns `422 UNSUPPORTED_SCHEMA`.
- Elements are every `IfcElement` instance. `properties` holds instance psets/qtos (`source: "instance"`) and the type object's psets (`source: "type"`).
- `value` is a JSON scalar (string, number, bool) or `null`. Enumerated and list values become a string joined with `; `.
- `predefined_type` is `null` when it is empty, `NOTDEFINED` or `USERDEFINED`.

### `POST /preview`

Applies transform chains to sample values. JSON body:

```json
{ "items": [ { "id": "any", "values": ["900x2100", "1000x2100"], "transforms": [ {"name":"split","args":{"pattern":"(\\d+)\\s*[xX]\\s*(\\d+)","group":1}}, {"name":"parse_number","args":{}} ] } ] }
```

Response `200`:

```json
{ "items": [ { "id": "any", "results": [ {"before":"900x2100","after":900,"error":null}, {"before":"1000x2100","after":1000,"error":null} ] } ] }
```

An unknown transform name returns `422 UNKNOWN_TRANSFORM`.

### `POST /repair`

Multipart: `file` (the original IFC) and `plan` (JSON text):

```json
{
  "programme_code": "DemoProgramme",
  "operations": [
    {
      "global_id": "2O2Fr$t4X7Zf8NOew3FLOH",
      "rule_id": "6a1e…",
      "outcome": "property",
      "source": { "pset_name": "Mechanical", "prop_name": "Cooling_kW_Mfr", "source": "instance" },
      "targets": [
        { "kind": "property", "pset_name": "Pset_UnitaryEquipmentTypeAirConditioningUnit", "prop_name": "SensibleCoolingCapacity", "value_type": "IfcPowerMeasure", "transforms": [ {"name":"unit","args":{"from":"kW","to":"W"}} ] }
      ]
    },
    { "global_id": "…", "rule_id": "…", "outcome": "classify", "source": {"pset_name":"Identity Data","prop_name":"Family","source":"type"},
      "targets": [ { "kind": "class", "ifc_class": "IfcUnitaryEquipment", "predefined_type": "AIRCONDITIONINGUNIT", "transforms": [ {"name":"match","args":{"pattern":"split ac|air ?con"}} ] } ] },
    { "global_id": "…", "rule_id": "…", "outcome": "transform", "source": {"pset_name":"Dimensions","prop_name":"Size","source":"instance"},
      "targets": [
        { "kind": "attribute", "ifc_class": "IfcDoor", "attribute_name": "OverallWidth", "value_type": "IfcPositiveLengthMeasure", "transforms": [ {"name":"split","args":{"pattern":"(\\d+)\\s*[xX]\\s*(\\d+)","group":1}}, {"name":"parse_number","args":{}} ] },
        { "kind": "attribute", "ifc_class": "IfcDoor", "attribute_name": "OverallHeight", "value_type": "IfcPositiveLengthMeasure", "transforms": [ {"name":"split","args":{"pattern":"(\\d+)\\s*[xX]\\s*(\\d+)","group":2}}, {"name":"parse_number","args":{}} ] }
      ] },
    { "global_id": "…", "rule_id": "…", "outcome": "extension", "source": {"pset_name":"Other","prop_name":"AssetTag_NEOM","source":"instance"},
      "targets": [ { "kind": "extension", "prop_name": "AssetTag", "value_type": "IfcLabel", "transforms": [] } ] }
  ]
}
```

Rules for the worker:

- Operations apply in order: all `classify` operations first, then the rest.
- `property` targets are written to the standard pset on the occurrence when `source.source` is `instance`, and on the type object when it is `type`. Create the pset if it is missing. Cast the value to `value_type`.
- `attribute` targets set the entity attribute on the occurrence.
- `class` targets call `ifcopenshell.api.root.reassign_class` (and on the type object, to the paired type class, when one exists).
- `extension` targets are written to `CPset_<programme_code>` on the occurrence. Never write a `Pset_` name for an extension.
- Keep every original custom pset.
- On every changed element, write `CPset_ComplianceLayerAudit` with `AppliedRuleIds` (string, ids joined with `;`) and `RepairedAt` (ISO timestamp).
- `keep` operations are not sent.

Response `200`:

```json
{
  "file_b64": "<base64 of the repaired IFC>",
  "applied": [
    { "global_id": "…", "rule_id": "…", "before": {"pset_name":"Mechanical","prop_name":"Cooling_kW_Mfr","value":35.0},
      "after": [ {"kind":"property","pset_name":"Pset_UnitaryEquipmentTypeAirConditioningUnit","prop_name":"SensibleCoolingCapacity","value":35000.0} ] }
  ],
  "skipped": [ { "global_id": "…", "rule_id": "…", "reason": "split: no match for '900 by 2100'" } ],
  "stats": { "elements_changed": 12, "properties_written": 30, "elements_reclassified": 4 }
}
```

`global_id` in `applied` is the element's GlobalId after repair (reassign_class keeps the GlobalId).

### `POST /validate`

Multipart: `file` (an IFC) and `ids` (an IDS XML file). Runs ifctester. Response `200`:

```json
{
  "passed": 40,
  "failed": 8,
  "pass_rate": 0.833,
  "specifications": [
    { "name": "Doors have a fire rating", "status": false, "applicable": 10, "passed": 4, "failed": 6,
      "failures": [ { "global_id": "…", "ifc_class": "IfcDoor", "reason": "The property set does not exist" } ] }
  ],
  "report": { "…": "ifctester's own JSON report, unchanged" }
}
```

- `passed` and `failed` count (specification, applicable entity) pairs. `pass_rate = passed / (passed + failed)`, or `1.0` when nothing applies.
- An invalid IDS file returns `422 INVALID_IDS`.

### `POST /score`

Multipart: `file` (the repaired IFC) and `answer_key` (the `answer_key.json` written by `testdata/damage.py`). Response `200`:

```json
{ "recall": 0.92, "precision": 0.97, "by_damage_type": { "moved_to_custom_pset": {"expected": 20, "recovered": 19, "wrong": 0} } }
```

## 6. Answer key (`testdata/damage.py`)

```json
{
  "seed": 101,
  "profile": "contractor_a",
  "clean_file": "contractor_a.clean.ifc",
  "damages": [
    { "type": "moved_to_custom_pset", "global_id": "…",
      "expected": { "kind": "property", "pset_name": "Pset_DoorCommon", "prop_name": "FireRating", "value": "EI60" },
      "damaged": { "pset_name": "Identity Data", "prop_name": "FR_Rating", "value": "60 min" } }
  ]
}
```

Damage `type` values: `moved_to_custom_pset`, `unit_changed`, `enum_to_text`, `merged_dimensions`, `class_in_name_only`, `housekeeping_added`, `reclassified_to_proxy`, `value_dropped`. `expected.kind` is `property`, `attribute`, `class` or `none` (for housekeeping and dropped values, which cannot be recovered and are excluded from recall).

## 7. Batch 2 additions (2026-12-10)

These extend sections 2 and 5. Existing fields and endpoints keep their shapes.

### 7a. Reference index additions

- `pset_index.json` records gain `definition_source`: `ifcopenshell` or `ifc4x-development`. When `IFC4.x-development/docs/properties/<letter>/<Name>.md` has a longer definition than IfcOpenShell, use it (SPEC §7d).
- `bsdd_uri` is filled only where the concept exists in the bSDD IFC 4.3 dictionary (checked through the bSDD API at build time and cached under `data/reference/cache/`). Properties use the bSDD property URI for the property name. Never build a URI by pattern without checking it. `--skip-bsdd` leaves every `bsdd_uri` null.
- `entities.json` `type_class` comes from `IFC4.x-development/schemas/mvd/GeneralUsage/ObjectTyping.csv` when the file is available, else from the `<Name>Type` naming rule. Each entity gains `type_class_source`: `object_typing_csv` or `naming_rule`.
- Concepts present in `IFC4.x-development/schemas/*.uml` but missing from the IfcOpenShell templates are added with `source_note: "ifc4x-development-uml"` (SPEC §7b step 4). The build prints how many.
- `data/reference/changes.json` (generated, gitignored) reports what changed in `IFC4.x-development` between the pinned ref and the latest `master`: `{ "pinned": "<sha>", "latest": "<sha>", "commits": n, "added": [...], "removed": [...], "changed": [...] }` at pset/property level. `REFERENCE_VERSION` gains `ifc4x_development_commit=<sha>`.
- `data/reference/embeddings.json` (generated, gitignored): `{ "model": "BAAI/bge-small-en-v1.5", "dim": 384, "vectors": { "<concept uri>": [384 floats] } }` for every concept with a definition. Rails loads it in `reference:load`.

### 7b. New and changed worker endpoints

All need the bearer token, run in the isolated child process, and use the existing error shape.

`POST /parse` adds `header.schema_check`:

```json
{ "file_schema": "IFC4X3_ADD2", "official_identifier": "IFC4X3_ADD2", "supported": true, "warnings": [] }
```

`official_identifier` comes from the `SCHEMA` line of the release's `IFC4X3_ADD2.exp` (downloaded by `make reference`, cached) for IFC4X3 files, and from IfcOpenShell's built-in schema names for IFC2X3 and IFC4. A file whose `FILE_SCHEMA` is an older 4.3 draft (for example `IFC4X3_RC4`) is accepted with a warning.

`POST /validate` accepts an optional form field `bcf=true`. The response then adds `"bcf_b64": "<base64 BCF 2.1 zip>"`, built by ifctester's BCF reporter. Without the field the response is unchanged.

`POST /ids/check`. Multipart `ids` (the IDS XML). Validates against IDS 1.0 `ids.xsd` with ifctester. Response `200`:

```json
{ "valid": true, "errors": [], "ifc_versions": ["IFC4X3_ADD2"],
  "specifications": [ { "name": "Doors have a fire rating", "applicability": "IfcDoor", "requirements": ["Pset_DoorCommon.FireRating (IfcLabel) required"] } ] }
```

`valid: false` returns `200` with each schema error as a string in `errors`. It is not an HTTP error.

`POST /ids/build`. JSON body, a structured rule set that Claude drafts (SPEC §11 stretch goal):

```json
{ "title": "Fire rating rules", "ifc_version": "IFC4X3_ADD2",
  "specifications": [
    { "name": "Every door needs a fire rating", "description": "…",
      "applicability": { "entity": "IfcDoor", "predefined_type": null },
      "requirements": [
        { "facet": "property", "pset_name": "Pset_DoorCommon", "prop_name": "FireRating", "value_type": "IfcLabel", "cardinality": "required", "value": null },
        { "facet": "attribute", "name": "OverallWidth", "cardinality": "required", "value": null }
      ] } ] }
```

`facet` is `property`, `attribute`, `entity` or `classification`. `cardinality` is `required`, `optional` or `prohibited`. `value` is a string, a number or `null` (any value). The worker builds the IDS with ifctester's object model and validates it. Response `200`: `{ "xml": "<ids …>", "valid": true, "errors": [] }`. An unknown entity, pset or property returns `422 INVALID_IDS_DRAFT` with the name in the message.

`POST /embed`. JSON `{ "texts": ["…", "…"] }`, at most 256 texts of at most 2,000 characters each. Response `{ "model": "BAAI/bge-small-en-v1.5", "dim": 384, "vectors": [[…], […]] }`. The model runs locally in the worker (fastembed, ONNX); no text leaves the machine. The Docker image downloads the model at build time.

### 7c. Per-element classify

`classify` targets now act per element. When the elements to reclassify share a type object with elements that stay (for example AC units and planters under one proxy type), the worker first moves the reclassified elements to a copy of the type, then reclassifies that copy and its elements. Elements that do not match keep the original type and class. `stats.types_split` counts the copies.
