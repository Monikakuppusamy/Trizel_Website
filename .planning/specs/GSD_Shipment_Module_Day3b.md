# GSD Spec: Shipment Module — Day 3b (Lead Time Engine + At-Risk Auto-Flagging + Export)

**Date:** Feb 28, 2026  
**Author:** Vijay Viswanathan  
**Branch:** `feat/shipment-tracking-v1`  
**Source Spec:** Trizel_Shipment_Module_Spec_v1.2  
**Sprint:** 3 (of 7)  
**Estimated Time:** 3 hours  
**Prerequisite:** Day 1-3 (all phases) COMPLETE

---

## CONTEXT

### What's Already Built
- Full Shipment module: list page, detail page, upload template, LSP dashboard, manual override
- Database has `shipment_lead_time_config` table (Day 1) with: `origin_days` (default 21), `p2p_days`, `destination_days` (default 7), `risk_threshold_days` (default 7), `lane_origin`, `lane_destination`
- `shipments` table has `is_at_risk` BOOLEAN and `risk_reason` TEXT fields (Day 1)
- `target_delivery_date` field exists on shipments but is never auto-calculated yet

### What We're Building
Two features that add the "intelligence" layer to the Shipment module:

1. **Lead Time Engine + At-Risk Auto-Flagging** — Auto-calculate target delivery date, auto-flag at-risk and delayed shipments on every milestone update
2. **Export CSV/XLSX** — Download shipment data from both portals

### Key Business Rules Being Implemented
- **BR-03:** Target Delivery Date = Order Placement Date + Origin benchmark + P2P transit + Destination benchmark. Auto-recalculated when benchmarks change.
- **BR-05:** At-Risk flag: ETA ≤ Target Delivery Date + 7 days (threshold configurable). Recalculated on every milestone update.
- **BR-06:** Delayed flag: Current date > Target Delivery Date AND status is not Delivered/Completed. Calculated daily or on milestone update.
- **BR-12:** Lead time benchmarks configurable per org. Defaults: Origin=21d, Destination=7d (Lovisa-confirmed).

---

## TRIZEL CODEBASE PATTERNS (SAME AS DAY 1-3 — MUST FOLLOW)

Same theme, UI rules, server action patterns, and file organization as Day 1-3 spec. Refer to GSD_Shipment_Module_Day3.md for full details.

---

## TASK PLAN

### Phase 6: Lead Time Engine + At-Risk Auto-Flagging (~2 hours)

#### Task 6.1: Lead Time Configuration UI + Server Actions

**Files:**
- `apps/web/app/home/[account]/shipments/_components/lead-time-settings.tsx` (new — Client Component)
- `apps/web/app/home/[account]/shipments/_lib/server/lead-time-actions.ts` (new)
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` (update — add getLeadTimeConfig query)

**Action:**

**lead-time-actions.ts** — Two server actions:

**`getOrCreateLeadTimeConfig`** — Fetch or create default config:
```ts
// If no config exists for this account_id, insert defaults:
// origin_days=21, destination_days=7, risk_threshold_days=7, p2p_days=NULL
// Return the config row
```

**`updateLeadTimeConfig`** — Save updated benchmarks:
```ts
const updateLeadTimeConfigSchema = z.object({
  accountId: z.string().uuid(),
  originDays: z.number().int().min(1).max(365),
  p2pDays: z.number().int().min(1).max(365).nullable(),
  destinationDays: z.number().int().min(1).max(365),
  riskThresholdDays: z.number().int().min(1).max(90),
  laneOrigin: z.string().max(10).optional(),
  laneDestination: z.string().max(10).optional(),
});
```

Logic on save:
1. Update `shipment_lead_time_config` row
2. **BR-03:** Recalculate `target_delivery_date` for ALL shipments in this org that have `order_placement_date` set:
   - `target_delivery_date = order_placement_date + origin_days + (p2p_days ?? 0) + destination_days`
   - Log each change in `shipment_audit_log` with `change_source='system'`, reason='Lead time benchmark updated'
3. **BR-05/BR-06:** Trigger risk recalculation for all affected shipments (call shared function from Task 6.2)

**lead-time-settings.tsx** — Settings panel (accessible from shipment list page via ⚙️ icon, Customer Owner/Admin only):
- Form with fields: Origin Days, P2P Days (optional), Destination Days, Risk Threshold Days, Lane Origin (port code), Lane Destination (port code)
- Current values pre-filled
- "Save" button → calls `updateLeadTimeConfig`
- Info text: "Changing benchmarks will recalculate target delivery dates and at-risk flags for all shipments"
- Render as a Dialog/Sheet triggered from a settings icon on the shipment list page header

**Verify:**
- Config auto-created with defaults on first access
- Can update all fields
- Saving recalculates target_delivery_date for all shipments
- Audit log entries created for each recalculated target delivery date

**Done:** Lead time config UI and server actions working

---

#### Task 6.2: At-Risk / Delayed Auto-Flagging Engine

**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/risk-engine.ts` (new)
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (update — call risk engine after import)
- `apps/web/app/home/[account]/shipments/_lib/server/milestone-actions.ts` (update — call risk engine after override)
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts` (update — call risk engine after create)

**Action:**

**risk-engine.ts** — Shared function called after any milestone change:

```ts
export async function recalculateShipmentRisk(
  client: SupabaseClient,
  shipmentId: string,
  accountId: string
): Promise<{ isAtRisk: boolean; riskReason: string | null }>
```

Logic:
1. Fetch the shipment record and the org's lead time config
2. **BR-03 — Auto-calculate Target Delivery Date** (if not manually set):
   - If `order_placement_date` exists:
     - `target = order_placement_date + config.origin_days + (config.p2p_days ?? 0) + config.destination_days`
     - Update `target_delivery_date` on shipment if different from current
3. **BR-05 — At-Risk Check:**
   - If `eta` exists AND `target_delivery_date` exists:
     - `isAtRisk = eta > (target_delivery_date - config.risk_threshold_days)`
     - Risk reason: "ETA ({eta}) is within {threshold} days of target delivery ({target})"
   - If `eta` is NULL but `target_delivery_date` exists and shipment is active:
     - Check if current milestone progression suggests delay (optional heuristic)
4. **BR-06 — Delayed Check:**
   - If `today > target_delivery_date` AND status NOT in ('delivered', 'completed'):
     - `isAtRisk = true`
     - Risk reason: "DELAYED: Target delivery date ({target}) has passed"
5. If neither at-risk nor delayed:
   - `isAtRisk = false`, `riskReason = null`
6. Update shipment: `is_at_risk`, `risk_reason`
7. If `is_at_risk` changed, log in `shipment_audit_log` with `change_source='system'`

**Integration points** — Call `recalculateShipmentRisk` from:
- `confirmTemplateImport` (upload-actions.ts) — after each shipment update
- `updateMilestone` (milestone-actions.ts) — after each manual override
- `createShipment` (shipment-actions.ts) — after creation (to set initial target_delivery_date)
- `updateLeadTimeConfig` (lead-time-actions.ts) — batch recalculate all shipments

**Verify:**
- Creating a shipment auto-calculates target_delivery_date from defaults (21 + 0 + 7 = 28 days from order_placement_date)
- Uploading milestones with ETA close to target triggers at-risk flag
- Setting ETA past target triggers at-risk with reason
- Shipment past target_delivery_date AND not delivered shows "DELAYED" reason
- Changing lead time config recalculates all shipments
- KPI "At Risk" card count reflects auto-flagged shipments
- Audit log shows system-generated risk flag changes

**Done:** At-risk engine running automatically on every milestone change

---

### Phase 7: Export CSV/XLSX (~1 hour)

#### Task 7.1: Export Server Action + UI Button

**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/export-actions.ts` (new)
- `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` (update — add export button)
- `apps/web/app/home/[account]/shipments/_components/lsp-shipment-dashboard.tsx` (update — add export button)

**Action:**

**export-actions.ts** — Server action to generate export:

```ts
const exportShipmentsSchema = z.object({
  accountId: z.string().uuid(),
  format: z.enum(['csv', 'xlsx']),
  filter: z.object({
    phase: z.enum(['all', 'origin', 'in_transit', 'final_mile', 'at_risk']).optional(),
    search: z.string().optional(),
  }).optional(),
});
```

Logic:
1. Query shipments for the account (same query as list page, respects RLS for LSP)
2. Apply optional phase/search filters
3. Build export data with columns:
   - PO Number, Shipment # (HBL), Container Number, Status, Phase, Destination
   - Order Placement Date, Booking Date, Empty Pickup Date, Container Loading Date, Gate-In Date
   - ETD, ATD, ETA, ATA, Customs Clearance Date, Target Delivery Date, Actual Delivery Date, Empty Return Date
   - At Risk (Yes/No), Risk Reason
4. **CSV format:** Generate CSV string with headers, return as downloadable blob
5. **XLSX format:** Use a lightweight library (e.g., `xlsx` or build manually) to create Excel file, return as downloadable blob
6. Return: `{ data: base64EncodedFile, filename: 'trizel-shipments-{date}.{ext}', mimeType }`

**Dashboard updates** — Both Customer and LSP dashboards:
- "Export" dropdown button next to search/filter area
- Two options: "Export as CSV" and "Export as Excel"
- Exports respect current tab filter (e.g., if on "At Risk" tab, export only at-risk shipments)
- Loading state during export generation
- Browser triggers file download on success

**Verify:**
- Export button visible on both Customer and LSP dashboards
- CSV export downloads with correct headers and data
- XLSX export downloads with correct headers and data
- Export respects active tab filter (At Risk tab → only at-risk rows)
- Export respects search filter
- LSP export only includes their assigned shipments (RLS)
- Empty state: export with no data shows empty file with headers only

**Done:** Export working for both formats on both portals

---

## GIT WORKFLOW

```bash
# Continue on existing branch
git checkout feat/shipment-tracking-v1

# After Task 6.1
git add . && git commit -m "feat(shipments): add lead time config UI + server actions (BR-03, BR-12)"

# After Task 6.2
git add . && git commit -m "feat(shipments): add at-risk auto-flagging engine (BR-05, BR-06)"

# After Task 7.1
git add . && git commit -m "feat(shipments): add CSV/XLSX export for both portals"

# After verify passes
git push origin feat/shipment-tracking-v1
```

---

## VERIFICATION CHECKLIST (/gsd:verify)

### Lead Time Engine (Phase 6)
- [ ] Lead time config auto-creates with defaults (origin=21, destination=7, threshold=7)
- [ ] Settings dialog opens from ⚙️ icon (Customer Owner/Admin only)
- [ ] Can update all benchmark fields
- [ ] BR-03: target_delivery_date auto-calculated on shipment creation
- [ ] BR-03: target_delivery_date recalculated when benchmarks change
- [ ] BR-05: At-risk flag set when ETA ≤ target + threshold
- [ ] BR-06: Delayed flag set when today > target AND not delivered
- [ ] Risk reason text populated with human-readable explanation
- [ ] KPI "At Risk" count updates after flagging
- [ ] Audit log entries for system-generated risk changes
- [ ] Risk engine called after template import
- [ ] Risk engine called after manual override
- [ ] Risk engine called after shipment creation

### Export (Phase 7)
- [ ] Export dropdown visible on Customer dashboard
- [ ] Export dropdown visible on LSP dashboard
- [ ] CSV export downloads with correct 20+ columns
- [ ] XLSX export downloads with correct 20+ columns
- [ ] Export respects active tab filter
- [ ] Export respects search filter
- [ ] LSP export scoped to assigned shipments only
- [ ] Empty export generates file with headers only

### General
- [ ] `pnpm typecheck` — zero errors
- [ ] `pnpm lint:fix` — zero warnings
- [ ] All 3 commits clean on `feat/shipment-tracking-v1`
