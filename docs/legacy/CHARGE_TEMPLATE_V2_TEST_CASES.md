# Charge Template v2 — Test Cases & Use Cases

**Last updated:** 6 April 2026
**Spec:** [Notion — Charge Template v2](https://www.notion.so/32e9a11320b6819fad94e488a8fb6204)

---

## Phase 1: Multi-Select Locations

### UC-1.1: Create template with multiple origins
**Scenario:** LSP needs a fuel surcharge template covering NSW, VIC, QLD
1. Navigate to Charge Templates → Create Template
2. Set name: "AU Fuel Surcharge — Multi State"
3. Origin Countries: select AUS
4. Origin Locations: search and add AUSYD, AUMEL, AUBNE
5. Transport mode: Sea
6. Add charge: Inland Fuel Surcharge, AUD, 100, per container
7. Save
**Expected:** Template created with 3 origin locations. List shows "O: AUSYD, AUMEL +1"

### UC-1.2: Edit template — add/remove locations
**Scenario:** Add a new port and remove an origin
1. Click "..." → Edit Template on the template from UC-1.1
2. Remove AUBNE from origins (click X tag)
3. Add AUADL to origins
4. Add POL: AUBOT
5. Save
**Expected:** Changes persisted. List view updated with new locations.

### UC-1.3: Country filtering cascades to locations
**Scenario:** Selecting a country filters location/port search results
1. Create new template
2. Select Origin Country: AUS
3. Search for origins — type "SYD"
**Expected:** Only Australian locations show in results (AUSYD etc.), not Shanghai (CNSHA)

### UC-1.4: Backward compatibility — single location templates
**Scenario:** Existing single-location templates still work
1. Check that templates created before Phase 1 appear correctly in the list
2. Edit an old template — locations should show as single tags
3. Save without changes
**Expected:** No errors, legacy data preserved

### UC-1.5: 50-location cap enforcement
**Scenario:** Cannot exceed 50 locations per dimension
1. Create template and try to add 51 origins
**Expected:** After 50, input disables with "Maximum 50 locations reached"

### UC-1.6: Matching — narrowness tiebreaker (EC-1)
**Scenario:** Two templates match, more specific one wins
1. Template A: Origins = [AUSYD, AUMEL, AUBNE], charge = $100
2. Template B: Origins = [AUSYD], charge = $200
3. Run matching query for origin = AUSYD
**Expected:** Template B wins (narrowness = 1 beats narrowness = 3)
```sql
SELECT * FROM get_matching_charge_template(
  '<lsp-account-id>'::uuid, 'AUSYD', NULL, NULL, NULL,
  'sea'::transport_mode, NULL, NULL
);
```

### UC-1.7: Matching — NULL input = don't filter
**Scenario:** Query without container type should still match templates that specify containers
1. Template has container_type = FCL, container_sizes = [20GP, 40GP]
2. Run matching query with container_type_id = NULL
**Expected:** Template matches (NULL = "don't care about container")

### UC-1.8: Country-level matching
**Scenario:** Template with only country code matches any location in that country
1. Template: Origin Country = AUS, no specific origins
2. Run matching query with origin = AUSYD
**Expected:** Template matches with score 0.5 (country match, not exact)

### UC-1.9: Empty dimensions = wildcard
**Scenario:** Template with no POL/POD specified matches all ports
1. Template: Origins = [AUSYD], no POL, no POD
2. Run matching query with origin = AUSYD, POL = AUBOT, POD = CNSHA
**Expected:** Template matches (empty POL/POD = wildcard)

---

## Phase 2: Overlap & Uniqueness Validation

### UC-2.1: Duplicate charge at same specificity — ERROR
**Scenario:** Two templates cover same locations with same charge
1. Template A exists: Origins = [AUSYD], charge = Ocean Freight, AUD, per container
2. Create Template B: Origins = [AUSYD], charge = Ocean Freight, AUD, per container
3. Click Save
**Expected:** Error dialog: "Ocean Freight already exists in template 'A' with overlapping scope." No "Save Anyway" button.

### UC-2.2: Hierarchy override — WARNING
**Scenario:** More specific template overrides parent's charge
1. Template A (broad): Origins = [AUSYD, AUMEL, AUBNE], charge = Fuel Surcharge $100
2. Create Template B (specific): Origins = [AUSYD], charge = Fuel Surcharge $150
3. Click Save
**Expected:** Warning dialog: "This charge will override the same charge in parent template 'A' for the overlapping lanes." "Save Anyway" button available.

### UC-2.3: Wildcard container overlap — WARNING
**Scenario:** Template with no containers overlaps with container-specific template
1. Template A: Origins = [AUSYD], containers = FCL 40GP, charge = THC
2. Create Template B: Origins = [AUSYD], no containers (wildcard), charge = THC
3. Click Save
**Expected:** Warning about wildcard container overlap

### UC-2.4: No overlap — different locations
**Scenario:** Templates with non-overlapping locations should not conflict
1. Template A: Origins = [AUSYD], charge = Ocean Freight
2. Create Template B: Origins = [CNSHA], charge = Ocean Freight
3. Click Save
**Expected:** No conflict dialog, saves directly

### UC-2.5: No overlap — different charges
**Scenario:** Same locations but different charges should not conflict
1. Template A: Origins = [AUSYD], charge = Ocean Freight
2. Create Template B: Origins = [AUSYD], charge = THC
3. Click Save
**Expected:** No conflict dialog, saves directly

### UC-2.6: No overlap — different currency/UOM
**Scenario:** Same charge code but different currency = no conflict
1. Template A: Origins = [AUSYD], charge = Ocean Freight, USD, per container
2. Create Template B: Origins = [AUSYD], charge = Ocean Freight, AUD, per container
3. Click Save
**Expected:** No conflict (different currency = different charge)

### UC-2.7: Edit-time overlap detection (EC-3)
**Scenario:** Editing a template to create an overlap that didn't exist at creation
1. Template A: POL = [AUBOT], charge = Ocean Freight
2. Template B: POL = [AUMEL], charge = Ocean Freight (no overlap at creation)
3. Edit Template A → add AUMEL to POL
4. Click Save
**Expected:** Overlap detected with Template B, warning/error shown

### UC-2.8: Self-exclusion on edit
**Scenario:** Editing a template should not conflict with itself
1. Edit Template A
2. Change the amount but keep same charge/locations
3. Click Save
**Expected:** No conflict (template excludes itself from overlap check)

### UC-2.9: Acknowledge warning and save
**Scenario:** User acknowledges a hierarchy override warning and proceeds
1. Trigger a hierarchy override warning (UC-2.2)
2. Click "Save Anyway"
**Expected:** Template saved successfully despite warning

---

## Template Hierarchy & Matching Behavior — Worked Examples

### Example 1: Broad vs Specific Templates (Wildcard POD)

**Setup:**
- **Template A** ("AU Fuel Surcharge"): Origins = [AUSYD, AUMEL], POD = [CNGUA], Charge = Fuel Surcharge $100
- **Template B** ("SYD Fuel Surcharge"): Origins = [AUSYD], no POD (wildcard), Charge = Fuel Surcharge $150

**Template B is the broader (parent) template** — it covers all AUSYD lanes regardless of destination.
**Template A is the more specific (child) template** — it covers AUSYD/AUMEL only when POD is CNGUA.

**Matching results per lane:**

| Lane (Origin → POD) | Template A | Template B | Winner | Reason |
|---------------------|-----------|-----------|--------|--------|
| AUSYD → CNGUA | ✅ score 2.0 | ✅ score 1.0 | **A** | A scores higher (origin 1.0 + POD 1.0) vs B (origin 1.0 + POD wildcard 0.0) |
| AUSYD → CNSHA | ❌ | ✅ score 1.0 | **B** | A's POD [CNGUA] doesn't match CNSHA |
| AUMEL → CNGUA | ✅ score 2.0 | ❌ | **A** | B's origin [AUSYD] doesn't match AUMEL |
| AUSYD → AUBNE | ❌ | ✅ score 1.0 | **B** | A's POD doesn't match, B's wildcard POD covers it |
| AUBNE → CNGUA | ❌ | ❌ | None | Neither template covers AUBNE origin |

**Real-world use case:** CIMC wants $150 fuel surcharge for all Sydney shipments, but a negotiated $100 rate specifically for Sydney → Guangzhou. Template A overrides B for that one lane.

**Overlap validation:** Phase 2 detects this as a **hierarchy override (warning)** — Template B is broader, Template A overrides for specific lanes. User acknowledges and saves.

### Example 2: Partial Origin Overlap

**Setup:**
- **Template A**: Origins = [AUSYD, AUMEL], Charge = THC $200
- **Template B**: Origins = [AUMEL, AUBNE], Charge = THC $180

**Overlap:** Both cover AUMEL with the same charge (THC). For AUMEL lanes, which template wins?

| Lane Origin | Template A | Template B | Winner | Reason |
|-------------|-----------|-----------|--------|--------|
| AUSYD | ✅ | ❌ | **A** | Only A covers AUSYD |
| AUMEL | ✅ narrowness=2 | ✅ narrowness=2 | **A** | Same score, same narrowness → A wins by created_at (older) |
| AUBNE | ❌ | ✅ | **B** | Only B covers AUBNE |

**Overlap validation:** Phase 2 detects this as a **duplicate charge at partial overlap (error)** — same charge at same specificity for AUMEL. User must resolve by removing THC from one template or splitting AUMEL into its own template.

### Example 3: Country vs Location Specificity

**Setup:**
- **Template A**: Origin Country = [AUS], no specific origins, Charge = Customs Clearance $300
- **Template B**: Origins = [AUSYD], Charge = Customs Clearance $250

**Template A covers ALL Australian origins at country level (score 0.5). Template B covers only Sydney (score 1.0).**

| Lane Origin | Template A | Template B | Winner | Reason |
|-------------|-----------|-----------|--------|--------|
| AUSYD | ✅ score 0.5 | ✅ score 1.0 | **B** | Exact match (1.0) beats country match (0.5) |
| AUMEL | ✅ score 0.5 | ❌ | **A** | Only A covers AUMEL (via country) |
| AUBNE | ✅ score 0.5 | ❌ | **A** | Only A covers AUBNE (via country) |

**Overlap validation:** Hierarchy override (warning) — B is more specific for Sydney lanes.

### Example 4: Multiple Dimensions Narrow Down

**Setup:**
- **Template A**: Origins = [AUSYD], POL = [AUBOT], POD = [CNSHA], Charge = Ocean Freight $1,000
- **Template B**: Origins = [AUSYD], no POL, no POD, Charge = Ocean Freight $1,200

| Lane | Template A score | Template B score | Winner |
|------|-----------------|-----------------|--------|
| AUSYD → AUBOT → CNSHA | 3.0 (origin+POL+POD) | 1.0 (origin only) | **A** |
| AUSYD → AUMEL → CNGUA | ❌ (POL mismatch) | 1.0 | **B** |

**Real-world:** A is the contracted rate for a specific route. B is the fallback rate for any other route from Sydney.

### Matching Priority Summary

The matching function resolves conflicts using this priority order:

1. **Match score** (highest wins) — more dimensions matched = higher score
2. **Narrowness** (lowest wins) — fewer selections across all dimensions = more specific
3. **Created date** (oldest wins) — tiebreaker for identical score + narrowness

**Scoring per dimension:**
- Exact location match in junction table = **1.0**
- Country-level match (no specific location) = **0.5**
- Wildcard (empty junction) = **0.0** (doesn't add to score, but doesn't filter out)
- Transport mode/container type/size with entries = **1.0**

---

## Phase 3: Percentage Charge Validation (Planned)

### UC-3.1: % charge with valid base
**Scenario:** Add Fuel Levy = 35% of Inland Haulage
1. Template has Inland Haulage charge
2. Add Fuel Levy with UoM = %, "Apply to" = Inland Haulage
**Expected:** Passes validation — base charge exists in same template

### UC-3.2: % charge with missing base — ERROR
**Scenario:** Add Fuel Levy referencing non-existent base charge
1. Template does NOT have Inland Haulage
2. Add Fuel Levy = 35% of Inland Haulage
**Expected:** Error: "Fuel Levy references Inland Haulage, but it's not present in this template or any parent template."

### UC-3.3: Circular dependency — ERROR
**Scenario:** Charge A = % of B, Charge B = % of A
1. Add Charge A = 10% of Charge B
2. Add Charge B = 5% of Charge A
**Expected:** Error: "Circular dependency detected between Charge A and Charge B"

---

## Phase 4: Charge Provenance Tracking (Planned)

### UC-4.1: Auto-link on template-based rate card creation
**Scenario:** Create rate card using template → provenance tracked
1. Create rate card from template charges
**Expected:** `rate_card_charge_sources` records created linking each charge to the template

### UC-4.2: Manual edit breaks provenance
**Scenario:** LSP edits a template-linked charge amount
1. Rate card has charge from template at $100
2. Edit to $120
**Expected:** `is_overridden = true` in `rate_card_charge_sources`

---

## Phase 5: Template Change Propagation (Planned)

### UC-5.1: Propagate template change to rate cards
**Scenario:** Template price changes, update all linked rate cards
1. Template Fuel Surcharge changes from $100 to $120
2. System shows: "47 rate cards across 12 customers affected"
3. LSP selects all → bulk create new versions
**Expected:** 47 new draft rate card versions created, enter approval workflow

### UC-5.2: Preserve manual overrides during propagation
**Scenario:** Customer had negotiated rate, template changes
1. Template: Ocean Freight = $1,000
2. Customer X: manually set to $950 (override)
3. Template updates to $1,100
**Expected:** Customer X keeps $950 (is_overridden = true), unless LSP explicitly resets

---

## SQL Diagnostic Queries

### Check template junction data
```sql
SELECT ct.id, ct.name,
  (SELECT array_agg(location_code) FROM charge_template_origins WHERE template_id = ct.id) as origins,
  (SELECT array_agg(port_code) FROM charge_template_pols WHERE template_id = ct.id) as pols,
  (SELECT array_agg(port_code) FROM charge_template_pods WHERE template_id = ct.id) as pods,
  (SELECT array_agg(location_code) FROM charge_template_destinations WHERE template_id = ct.id) as destinations,
  (SELECT array_agg(country_code) FROM charge_template_origin_countries WHERE template_id = ct.id) as origin_countries,
  (SELECT array_agg(country_code) FROM charge_template_destination_countries WHERE template_id = ct.id) as dest_countries
FROM charge_templates ct
WHERE ct.is_active = true
ORDER BY ct.created_at DESC;
```

### Test matching function
```sql
SELECT * FROM get_matching_charge_template(
  '<lsp-account-id>'::uuid,
  'AUSYD',      -- origin
  NULL,         -- pol
  NULL,         -- pod
  NULL,         -- destination
  'sea'::transport_mode,
  NULL,         -- container_type_id
  NULL          -- container_size_id
);
```

### Check RLS policies on junction tables
```sql
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE tablename LIKE 'charge_template_%'
ORDER BY tablename, policyname;
```
