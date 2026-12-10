# Demo fixtures

The worker generates these files, the backend's recorded AI responses cover these fields, and the e2e test walks through them. All three must agree. Change this file first.

## Seeded data (`backend/db/seeds.rb`)

Programme: **Demo Programme**, `code: DemoProgramme`.

| email | password | role | company (kind) |
|---|---|---|---|
| `contractor.a@naseej.test` | `naseej-demo` | contractor | Al Bina Contracting (contractor) |
| `contractor.b@naseej.test` | `naseej-demo` | contractor | Gulf MEP Contractors (contractor) |
| `engineer@naseej.test` | `naseej-demo` | engineer | Programme PMC (pmc) |
| `owner@naseej.test` | `naseej-demo` | owner | Programme Owner (owner) |
| `admin@naseej.test` | `naseej-demo` | admin | Programme Owner (owner) |

The seed also loads `data/ids/demo_programme.ids` as the programme's active RuleSet, named "Demo programme rules".

## Demo models (`make demo-data`)

`data/samples/contractor_a.ifc` (seed 101) and `data/samples/contractor_b.ifc` (seed 202), each with `<name>.answer_key.json`. Both are IFC4X3 files. Both headers name the same authoring tool, `Autodesk Revit 2025 (ENU)`, so both normalise to `source_tool = revit` and A's approved rules match B. Project length unit is millimetre.

| | contractor A | contractor B |
|---|---|---|
| storeys | 1 (`Level 1`) | 1 (`Level 1`) |
| walls | 8 | 6 |
| doors | 6 | 4 |
| slabs | 2 | 1 |
| AC units | 4 | 3 |
| planters (real proxies) | 2 | 1 |

B uses only field names that A also uses, so B needs no review once A's rules are approved.

### Damaged fields (identical names in A and B)

| element (true class) | custom pset . property | sample value | on | truth | outcome and transform chain | safety-critical |
|---|---|---|---|---|---|---|
| AC unit (`IfcUnitaryEquipment/AIRCONDITIONINGUNIT`, exported as `IfcBuildingElementProxy` with no predefined type) | `Identity Data.Family` | `Split AC 35kW` | type | class | `classify` → `ifc4x3:IfcUnitaryEquipment/AIRCONDITIONINGUNIT`, `[match "split ac\|air ?con"]` | no |
| AC unit | `Mechanical.Cooling_kW_Mfr` | `35.0` (IfcReal) | instance | `Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity` = 35000 W | `property`, `[unit kW→W]` | no |
| AC unit | `Other.AssetTag_NEOM` | `NEOM-AC-0001` | instance | none in IFC | `extension` → programme concept `asset-tag` | no |
| door (`IfcDoor`, predefined type blanked) | `Identity Data.FR_Rating` | `60 min` | instance | `Pset_DoorCommon.FireRating` = `EI60` | `transform`, `[parse_number, format "EI{}"]` | **yes** |
| door | `Dimensions.Size` | `900x2100` | instance | `IfcDoor.OverallWidth` = 900, `IfcDoor.OverallHeight` = 2100 | `transform` split into two targets: `[split (\d+)\s*[xX]\s*(\d+) group 1, parse_number]` and `[… group 2, parse_number]` | no |
| door | `Other.AssetTag_NEOM` | `NEOM-DR-0001` | instance | none in IFC | `extension` → `asset-tag` | no |
| wall (`IfcWall`) | `Identity Data.Ext` | `Yes` / `No` | instance | `Pset_WallCommon.IsExternal` | `property`, `[parse_bool]` | **yes** |
| wall | `Phasing.Status` | `New` / `Existing` | instance | `Pset_WallCommon.Status` = `NEW` / `EXISTING` | `transform`, `[enum_map {"new":"NEW","existing":"EXISTING","demolish":"DEMOLISH","temporary":"TEMPORARY"}]` | no |
| slab (`IfcSlab`) | `Structural.LoadBearing_YN` | `Y` | instance | `Pset_SlabCommon.LoadBearing` = true | `property`, `[parse_bool]` | **yes** |
| any | `Other.Workset` | `Workset1` | instance | tool housekeeping | `keep` | no |
| any | `Phasing.Phase Created` | `New Construction` | instance | tool housekeeping | `keep` | no |
| planter (true `IfcBuildingElementProxy`) | `Identity Data.Family` | `Planter Box` | type | stays a proxy | the AC `classify` rule's `match` step rejects it | no |

Damage also drops a few values entirely (`value_dropped`, excluded from recall) and blanks door predefined types.

The standard psets of each element are removed from the damaged file wherever the field moved to a custom pset, so the IDS check fails before repair.

## Programme rules (`data/ids/demo_programme.ids`)

IDS 1.0, validated against `IDS/1.0/ids.xsd` by ifctester. Specifications:

1. **Doors have a fire rating.** Applicability `IfcDoor`. Requirement `Pset_DoorCommon.FireRating` exists (IfcLabel).
2. **Doors have overall dimensions.** Applicability `IfcDoor`. Requirements attributes `OverallWidth` and `OverallHeight` exist.
3. **External walls are declared.** Applicability `IfcWall`. Requirement `Pset_WallCommon.IsExternal` exists (IfcBoolean).
4. **Slabs declare load bearing.** Applicability `IfcSlab`. Requirement `Pset_SlabCommon.LoadBearing` exists (IfcBoolean).
5. **AC units declare cooling capacity.** Applicability `IfcUnitaryEquipment` with predefined type `AIRCONDITIONINGUNIT`. Requirement `Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity` exists (IfcPowerMeasure).
6. **No unclassified equipment proxies.** Applicability `IfcBuildingElementProxy` whose `Name` matches `AC-.*`. Requirement: prohibited (every applicable element fails). Planters are named `PL-…` and are not applicable.

Expected result: the pass rate rises from below 0.3 before repair to 1.0 after repair on contractor A, once every proposal above is approved.

## Recorded AI responses (`backend/config/ai/recorded_responses.json`)

When `ANTHROPIC_API_KEY` is empty, the backend's fake proposer answers from this file, keyed by `source_pset` + `source_prop`. Groups are formed per (source pset, source prop, source unit), as SPEC §8 step 3 says; `Identity Data.Family` appears only on proxies (AC units and planters), so one rule covers it. It returns the outcome and chain in the table above, a rationale, and these confidences: `Workset` 0.97, `Phase Created` 0.96, `Cooling_kW_Mfr` 0.93, `Status` 0.91, `Family` on proxies 0.88, `Size` 0.86, `AssetTag_NEOM` 0.82, `FR_Rating` 0.9, `Ext` 0.92, `LoadBearing_YN` 0.94. `Cooling_kW_Mfr` also carries a rank-2 alternative, `Pset_UnitaryEquipmentTypeAirConditioningUnit.LatentCoolingCapacity` at 0.31, so the review screen shows "choose an alternative". Any key not in the file gets `no_match`.

With these numbers, bulk approve (≥ 0.9, not safety-critical) approves `Workset`, `Phase Created`, `Cooling_kW_Mfr` and `Status`. `FR_Rating`, `Ext` and `LoadBearing_YN` are safety-critical and need individual approval. `Family`, `Size` and `AssetTag_NEOM` are below 0.9 and need individual approval.

## Recorded IDS drafts (`backend/config/ai/recorded_ids_drafts.json`)

When `ANTHROPIC_API_KEY` is empty, the plain-language rule drafter answers from this file. It matches the owner's text case-insensitively after trimming and removing a final full stop. Any other text returns `503 AI_UNAVAILABLE` with the message "Set ANTHROPIC_API_KEY to draft rules from plain language."

| text | structured draft (docs/contracts.md §7b `POST /ids/build`) |
|---|---|
| `Every door needs a fire rating` | one specification "Every door needs a fire rating": applicability `IfcDoor`; requirement property `Pset_DoorCommon.FireRating`, `IfcLabel`, required |
| `External walls must say whether they are load bearing` | one specification: applicability `IfcWall`; requirements property `Pset_WallCommon.IsExternal` (`IfcBoolean`, value `true`, required) and `Pset_WallCommon.LoadBearing` (`IfcBoolean`, required) |
| `AC units need a cooling capacity and an asset tag` | one specification: applicability `IfcUnitaryEquipment` predefined type `AIRCONDITIONINGUNIT`; requirements `Pset_UnitaryEquipmentTypeAirConditioningUnit.SensibleCoolingCapacity` (`IfcPowerMeasure`, required) and `CPset_DemoProgramme.AssetTag` (`IfcLabel`, required) |
