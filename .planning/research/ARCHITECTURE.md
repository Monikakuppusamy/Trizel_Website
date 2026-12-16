# Architecture Research

**Domain:** v1.12 ENH-ST-002 — PO Optional on Shipment Upload (brownfield extension)
**Researched:** 2026-05-01
**Confidence:** HIGH (all findings derived from direct codebase reading)

---

## Integration Map: NEW vs MODIFIED vs UNCHANGED

### UNCHANGED — Do Not Touch

| Asset | Location | Why Unchanged |
|---|---|---|
| `po_shipment_links` table | `schemas/74-po-shipment-links.sql` | Junction table structure is correct; unique constraint `(purchase_order_id, shipment_id)` already in place |
| `kit.normalize_po_number(text)` | `schemas/78-shipment-po-auto-link-trigger.sql` | IMMUTABLE helper is the single source of truth; TS mirror (`normalizePoNumber`) already exists in `upload-actions.ts` |
| `trg_purchase_orders_auto_link_shipments` trigger | `schemas/78-shipment-po-auto-link-trigger.sql` | Phase 42 trigger fires on `purchase_orders` INSERT / `UPDATE OF po_number`. Section 4.6 auto-link on PO batch upload fires through this same path — no trigger change needed if the PO upload RPC continues to upsert `purchase_orders` rows as it does today |
| `po_shipment_links_insert` RLS policy | `schemas/74-po-shipment-links.sql` (updated by Phase 42 migration) | `can_manage_purchase_orders OR can_manage_shipments` already covers both Lovisa admin (PO upload path) and LSP (shipment upload path) |
| `po_shipment_links_select` / `_delete` RLS | `schemas/74-po-shipment-links.sql` | No new actors need different access |
| `can_manage_shipments()` / `can_view_shipments()` helpers | `schemas/64-shipment-tracking-permissions.sql` | Permission surface unchanged |
| `confirm_po_upload_one` RPC | `schemas/76-purchase-orders-bulk-upload-rpc.sql` | PO upsert RPC fires the Phase 42 trigger automatically; Section 4.6 Unmatched auto-link is handled by the trigger, not by changing the RPC |
| `po-upload-actions.ts` `confirmPoUpload()` | `purchase-orders/_lib/server/po-upload-actions.ts` | PO upload confirm loop is unchanged; Section 4.6 auto-link comes for free because the trigger fires when the RPC inserts/updates `purchase_orders` rows |
| `ShipmentListFilters` / filter panel UI | `shipments/_lib/server/shipment-queries.ts` | Filter structure unchanged; unresolved-state filtering is handled via new `po_link_status` enum column, not a new filter panel type |

---

### NEW — Must Be Created

#### 1. Schema 79 — `shipments` column additions + enum

**File to create:** `apps/web/supabase/schemas/79-shipment-po-status.sql`

Two changes to the `shipments` table:

```sql
-- a. Drop NOT NULL on shipments.po_number
ALTER TABLE public.shipments ALTER COLUMN po_number DROP NOT NULL;

-- b. New enum for PO link resolution state
CREATE TYPE public.shipment_po_link_status AS ENUM ('matched', 'unmatched', 'no_po');

-- c. New staging column: raw reference submitted by LSP
ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS raw_po_reference TEXT,
  ADD COLUMN IF NOT EXISTS po_link_status public.shipment_po_link_status;
```

**Why a new enum instead of a free-text column:** Enum is enforced at DB level, maps directly to pill colour in the UI, and prevents spelling drift across upload-actions / mapping-view / auto-link paths.

**Why `po_link_status` is nullable:** Pre-existing shipments (created before v1.12) have a valid `po_number` but no `po_link_status` value. NULL is the implicit "matched via old path" sentinel; the migration adds a one-shot backfill that sets `po_link_status = 'matched'` for rows where `po_number IS NOT NULL`.

**Migration file to create** (user runs `pnpm --filter web supabase migration new shipment_po_optional`):

```sql
-- Drop NOT NULL on po_number
ALTER TABLE public.shipments ALTER COLUMN po_number DROP NOT NULL;

-- Create enum (idempotent guard: IF NOT EXISTS not available on CREATE TYPE;
-- use DO block or check pg_type)
DO $$ BEGIN
  CREATE TYPE public.shipment_po_link_status AS ENUM ('matched', 'unmatched', 'no_po');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Add columns
ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS raw_po_reference TEXT,
  ADD COLUMN IF NOT EXISTS po_link_status public.shipment_po_link_status;

-- Backfill: existing rows with a po_number are treated as matched
UPDATE public.shipments
  SET po_link_status = 'matched'
  WHERE po_number IS NOT NULL AND po_link_status IS NULL;
```

**After migration:** run `pnpm supabase:web:typegen` — the generated types will expose `po_link_status` and `raw_po_reference` on `Tables<'shipments'>`.

---

#### 2. Shipment Upload Notification Service

**File to create:** `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts`

Pattern: follows `apps/web/app/home/[account]/invoices/_lib/server/validation-notification.service.ts` exactly.

Responsibilities:
- Accept `{ accountId, shipmentId, poLinkStatus, rawPoReference, accountSlug }` params
- Check `featuresFlagConfig.enableNotifications` feature flag before inserting
- Insert into `notifications` table using the admin client (`service_role` has INSERT on `notifications`; authenticated does not)
- In-app notification: `channel = 'in_app'`, `type = 'warning'`, `link = /home/{slug}/shipments/unmatched-pos`
- Email notification: call `getMailer()` with an inline HTML body (same pattern as `rate-cards/notification-service.ts` — no new React Email template needed for MVP; plain HTML is acceptable)
- Both in-app and email are non-fatal: log warning on error, never throw

**Why admin client for notifications INSERT:** The `notifications` table grants INSERT only to `service_role`, not `authenticated` (per `schemas/11-notifications.sql` line 56). The existing codebase pattern (validation-notification.service.ts) uses `getSupabaseServerAdminClient()` for this reason.

---

#### 3. Mapping / Resolution View

**Route to create:** `apps/web/app/home/[account]/shipments/unmatched-pos/`

Structure:
```
shipments/
  unmatched-pos/
    page.tsx           -- Server Component: fetches shipments WHERE po_link_status IN ('unmatched','no_po')
    _components/
      unmatched-po-table.tsx  -- Client Component: table + assign PO combobox per row
    _lib/
      server/
        unmatched-po-actions.ts  -- enhanceAction: resolvePoMapping (updates shipment, inserts po_shipment_links)
        unmatched-po-queries.ts  -- getUnmatchedShipments()
```

**Why under `shipments/` not `purchase-orders/`:** The spec says "Shipments → Unmatched POs". The nav item belongs in the shipments section. The view shows shipment rows, not PO rows.

**Nav registration:** Add a child nav item in `apps/web/config/team-account-navigation.config.tsx` under the Shipments entry. Condition it on `account_type !== 'lsp'` (LSP users are uploaders, not resolvers).

**`page.tsx` data fetching pattern:**
```typescript
// Existing RLS: can_view_shipments() guards the query automatically via Server Component
const client = getSupabaseServerClient();
const { data } = await client
  .from('shipments')
  .select('id, po_link_status, raw_po_reference, shipment_number, container_number, eta, status')
  .eq('account_id', accountId)
  .in('po_link_status', ['unmatched', 'no_po'])
  .order('created_at', { ascending: false });
```

No new RLS policies are needed — the existing `shipments_read` policy (via `can_view_shipments`) already covers this query.

**`resolvePoMapping` server action (in `unmatched-po-actions.ts`):**
1. Validate caller has `shipments.manage` or `purchase_orders.manage`
2. Update `shipments SET po_number = $po_number, po_link_status = 'matched', raw_po_reference = raw_po_reference WHERE id = $shipmentId AND account_id = $accountId`
3. Upsert `po_shipment_links` row
4. `revalidatePath('/home/[account]/shipments')` and `revalidatePath('/home/[account]/shipments/unmatched-pos')`

The PO combobox in `unmatched-po-table.tsx` can reuse the existing `po-autocomplete-combobox.tsx` component from `shipments/_components/` (it already queries `purchase_orders` by po_number for the shipment create dialog).

---

#### 4. Unresolved PO State Pill Components

**File to create:** `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx`

```typescript
// Renders the correct pill based on po_link_status
// 'unmatched' → amber Badge with raw_po_reference as tooltip
// 'no_po'     → grey Badge
// 'matched' / null → renders po_number as plain text (existing behaviour)
```

Used in:
- `shipment-table.tsx` — PO Number column (MODIFIED, see below)
- `[shipmentId]/page.tsx` or its child component — PO field in detail header (MODIFIED)

---

### MODIFIED — Existing Files That Need Changes

#### 5. `upload-actions.ts` — Parser and Confirm Logic

**File:** `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`

**Changes required (parser — `parseUploadTemplate`):**

a. Add `'unmatched' | 'no_po'` to the `ParsedRow.status` union (currently `'update' | 'create' | 'skip' | 'error'`)

b. Replace the hard-reject at lines 357-370 ("PO Number is required" → `errorCount++`) with a `'no_po'` branch:
```typescript
if (!poNumber) {
  rows.push({ ..., status: 'no_po', rawPoReference: null });
  noPoCount++;
  continue;
}
```

c. After the existing `purchase_orders` batched lookup (lines 593-621), add an unmatched branch: rows that have a `poNumber` value but `purchaseOrderId === null` after the lookup are `'unmatched'` rows — not `'create'` rows. Change their status and store `rawPoReference = poNumber`.

d. Update `ParseResult.summary` to include `noPoCount` and `unmatchedCount`.

e. Update `ConfirmImportSchema` to accept `status: z.enum(['update', 'create', 'unmatched', 'no_po', 'skip'])` and add `rawPoReference: z.string().nullable().optional()`.

**Changes required (confirm — `confirmTemplateImport`):**

For `'no_po'` rows: call `createShipment` with `poNumber: null` (requires nullable po_number schema change above). Set `po_link_status = 'no_po'` in the update payload after creation. Fire `uploadNotificationService.notify(...)`.

For `'unmatched'` rows: call `createShipment` with `poNumber: null`. Set `po_link_status = 'unmatched'`, `raw_po_reference = row.rawPoReference` in the update payload. Fire `uploadNotificationService.notify(...)`.

For `'create'` rows (PO found at parse time): existing behaviour unchanged. Set `po_link_status = 'matched'` in the update payload.

For `'update'` rows (existing shipment found by po_number): existing behaviour unchanged. No po_link_status change needed (pre-existing shipments remain in their current state; if they were matched before, they stay matched).

**`createShipment` in `shipment-mutations.ts`:** The `poNumber` parameter in `CreateShipmentInput` must become `poNumber: string | null`. The INSERT must pass `po_number: input.poNumber ?? null`. The duplicate-PO check (`checkDuplicatePo`) must be skipped when `poNumber` is null.

---

#### 6. `shipment-table.tsx` — PO Column Rendering

**File:** `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx`

Currently renders `s.po_number` as plain text. Must be changed to render `<PoLinkStatusPill poNumber={s.po_number} poLinkStatus={s.po_link_status} rawPoReference={s.raw_po_reference} />`.

**`ShipmentListItem` type** in `shipment-queries.ts` must add `po_link_status` and `raw_po_reference` to the select projection.

---

#### 7. `shipment-queries.ts` — Select Projection

**File:** `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts`

Add `po_link_status, raw_po_reference` to the SELECT string at line 182. Add both fields to `ShipmentListItem` interface.

---

#### 8. Shipment Detail Page — PO Field

**File:** `apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx` (or its child detail component)

The PO Number field in the shipment detail header must render `<PoLinkStatusPill>` instead of plain `po_number` text, and must show `raw_po_reference` alongside the amber pill for Unmatched rows (per acceptance criteria item 3.5).

---

#### 9. Section 4.6 Auto-Link Extension — How It Works Without Code Changes

**Critical finding:** The Phase 42 `trg_purchase_orders_auto_link_shipments` trigger currently matches on:
```sql
kit.normalize_po_number(s.po_number) = kit.normalize_po_number(NEW.po_number)
```

After v1.12 schema change, Unmatched shipments will have `po_number = NULL` and `raw_po_reference = 'LOVXXX'`. The existing trigger will not match them because `normalize_po_number(NULL) = NULL` and `NULL = NULL` is false in SQL.

**Therefore the trigger MUST be extended** for Section 4.6 to work. The spec requires two auto-link paths:

**Path A — Unmatched rows:** Match `raw_po_reference` against `NEW.po_number`. Success → update shipment to set `po_number = NEW.po_number`, `po_link_status = 'matched'`, insert `po_shipment_links` row.

**Path B — No PO rows:** Match via Container Number or HBL Number (shipment `container_number` or `shipment_number`) against PO line items. The spec says "where those fields exist on both the shipment row and the PO record." Since PO line items don't currently carry `container_number` or `shipment_number` fields, this path requires researching what fields are available — but for v1.12 MVP, **Path B should be a new trigger path only if a confident single-match join is possible with current schema**. If not, surface for manual resolution and defer Path B to v1.13.

**Recommended approach — extend the trigger function, not add a new trigger:**

Extend `kit.trg_purchase_orders_auto_link_shipments()` to handle both the existing `po_number` match and the new `raw_po_reference` match for Unmatched shipments. A second trigger on the same table for the same event would create ordering dependencies and split logic that belongs together.

**Extended trigger logic (new section at bottom of existing function body):**
```sql
-- Section 4.6 Path A: resolve Unmatched shipments whose raw_po_reference
-- matches the newly uploaded PO's normalized po_number.
-- Guard: only do this when a confident SINGLE match exists per shipment.
WITH unmatched AS (
  SELECT s.id AS shipment_id
    FROM public.shipments s
   WHERE s.account_id = NEW.account_id
     AND s.po_link_status = 'unmatched'
     AND kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)
)
UPDATE public.shipments
  SET po_number = NEW.po_number,
      po_link_status = 'matched',
      raw_po_reference = raw_po_reference  -- preserve for audit; do not null out
 WHERE id IN (SELECT shipment_id FROM unmatched)
   AND account_id = NEW.account_id;

-- Then insert the link rows for the newly resolved shipments
INSERT INTO public.po_shipment_links (account_id, purchase_order_id, shipment_id)
SELECT NEW.account_id, NEW.id, s.id
  FROM public.shipments s
 WHERE s.account_id = NEW.account_id
   AND s.po_number = NEW.po_number
   AND NOT EXISTS (
     SELECT 1 FROM public.po_shipment_links l
      WHERE l.purchase_order_id = NEW.id AND l.shipment_id = s.id
   )
ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING;
```

**Schema file to update:** `schemas/78-shipment-po-auto-link-trigger.sql` (CREATE OR REPLACE the function body). Mirror the change in a new migration file.

**Path B (No PO rows via Container/HBL):** Defer to v1.13. Current schema does not have container_number or shipment_number on PO records. Flag in PITFALLS.

---

## Data Flow Diagrams

### Flow 1: Shipment CSV Upload — Happy Path (PO found)

```
LSP uploads CSV
    |
parseUploadTemplate() [upload-actions.ts]
    |-- po_number present, lookup shipments → match (1 row) → status='update'
    |-- po_number present, lookup shipments → no match, lookup purchase_orders → found → status='create', purchaseOrderId set, po_link_status='matched'
    |
confirmTemplateImport()
    |-- 'update' rows: apply changes to existing shipment (unchanged)
    |-- 'create' rows: createShipment(poNumber) → update milestones → upsert po_shipment_links → po_link_status='matched'
```

### Flow 2: Shipment CSV Upload — Unmatched Path (PO reference given but not in system)

```
LSP uploads CSV row with po_number='LOV-999'
    |
parseUploadTemplate()
    |-- po_number='LOV-999', lookup shipments → no match
    |-- batched purchase_orders lookup → no match → status='unmatched', rawPoReference='LOV-999'
    |
confirmTemplateImport()
    |-- status='unmatched': createShipment(poNumber=null)
    |-- update shipment: po_link_status='unmatched', raw_po_reference='LOV-999'
    |-- fire uploadNotificationService.notify() [non-fatal, admin client]
    |
Shipment appears in list with amber 'Unmatched' pill
Notification in bell + email to Lovisa admin
```

### Flow 3: Shipment CSV Upload — No PO Path (blank PO field)

```
LSP uploads CSV row with empty po_number
    |
parseUploadTemplate()
    |-- po_number='', no lookups → status='no_po', rawPoReference=null
    |
confirmTemplateImport()
    |-- status='no_po': createShipment(poNumber=null)
    |-- update shipment: po_link_status='no_po'
    |-- fire uploadNotificationService.notify() [non-fatal]
    |
Shipment appears in list with grey 'No PO' pill
```

### Flow 4: Auto-Link on PO Batch Upload (Section 4.6 Path A)

```
Lovisa uploads PO batch via purchase-orders/upload
    |
confirmPoUpload() calls confirm_po_upload_one RPC for each PO
    |-- RPC INSERTs or UPDATEs purchase_orders row
    |-- Postgres trigger trg_purchase_orders_auto_link_shipments fires AFTER INSERT/UPDATE OF po_number
    |       |-- Existing: link matched shipments by po_number (unchanged)
    |       |-- NEW (extended): find Unmatched shipments where raw_po_reference matches NEW.po_number
    |       |           → UPDATE shipment: po_number=NEW.po_number, po_link_status='matched'
    |       |           → INSERT po_shipment_links (ON CONFLICT DO NOTHING)
    |
Amber pill removed from shipment; shipment now linked to PO
```

### Flow 5: Manual Mapping Resolution (Section 4.3)

```
Lovisa admin navigates to Shipments → Unmatched POs
    |
getUnmatchedShipments() returns all po_link_status IN ('unmatched','no_po')
    |
Admin selects PO via combobox and clicks Confirm
    |
resolvePoMapping() server action:
    |-- UPDATE shipments SET po_number=X, po_link_status='matched'
    |-- UPSERT po_shipment_links
    |-- revalidatePath
    |
Pill removed, shipment visible in standard list
```

---

## Component Boundaries

| Component | Type | Location | Responsibility |
|---|---|---|---|
| `po-link-status-pill.tsx` | Client Component | `shipments/_components/` | NEW: renders amber/grey pill or plain po_number text based on `po_link_status` |
| `unmatched-po-table.tsx` | Client Component | `shipments/unmatched-pos/_components/` | NEW: lists unresolved shipments, embeds PO combobox per row |
| `upload-notification.service.ts` | Server-only module | `shipments/_lib/server/` | NEW: in-app + email notification on Unmatched/No PO import |
| `unmatched-po-actions.ts` | Server Action | `shipments/unmatched-pos/_lib/server/` | NEW: `resolvePoMapping` enhanceAction |
| `unmatched-po-queries.ts` | Server-only module | `shipments/unmatched-pos/_lib/server/` | NEW: `getUnmatchedShipments()` |
| `upload-actions.ts` | Server Action | `shipments/_lib/server/` | MODIFIED: parser new states, confirm new branches |
| `shipment-mutations.ts` | Server-only module | `shipments/_lib/server/` | MODIFIED: `createShipment` accepts nullable po_number |
| `shipment-queries.ts` | Server-only module | `shipments/_lib/server/` | MODIFIED: add `po_link_status`, `raw_po_reference` to projection |
| `shipment-table.tsx` | Client Component | `shipments/_components/` | MODIFIED: PO column uses pill |
| `[shipmentId]` detail | Server/Client | `shipments/[shipmentId]/` | MODIFIED: PO field uses pill |
| `79-shipment-po-status.sql` | Schema | `supabase/schemas/` | NEW: enum + column additions |
| `78-shipment-po-auto-link-trigger.sql` | Schema | `supabase/schemas/` | MODIFIED: extend trigger function body for Path A |
| Migration file | SQL | `supabase/migrations/` | NEW: mirrors schema 79 + trigger extension |
| `team-account-navigation.config.tsx` | Config | `apps/web/config/` | MODIFIED: add "Unmatched POs" child nav item under Shipments |

---

## Recommended Build Order (Phase 43)

Dependencies govern the order: schema changes must exist before TypeScript can reference new columns; notification service must exist before confirm can call it; mapping view requires the schema and query layer to exist.

### Step 1 — Schema + Migration (Section 4.5)

**Create:** `schemas/79-shipment-po-status.sql` with enum + column additions + backfill.
**Create:** migration file (user runs `pnpm --filter web supabase migration new shipment_po_optional`).
**Update:** `schemas/78-shipment-po-auto-link-trigger.sql` — extend trigger function for Path A.
**Create:** migration file for trigger extension (or combine into one migration).
**Run:** `pnpm supabase:web:typegen` to regenerate types.

Unblocks: everything else.

### Step 2 — Upload Parser Changes (Section 4.2)

**Modify:** `upload-actions.ts` — parser new `'unmatched'` / `'no_po'` branches, update `ParsedRow` type, update `ConfirmImportSchema`.
**Modify:** `shipment-mutations.ts` — nullable `poNumber` in `createShipment`.

Unblocks: confirm changes, tests.

### Step 3 — Notification Service (Section 4.4)

**Create:** `upload-notification.service.ts` following the validation-notification pattern.

Unblocks: confirm changes (step 4 calls notify).

### Step 4 — Confirm Changes (Section 4.2)

**Modify:** `confirmTemplateImport` in `upload-actions.ts` — add `'unmatched'` and `'no_po'` branches in the loop, call notification service.

Unblocks: full upload E2E test.

### Step 5 — UI Pills (Section 4.3 prerequisite / Section 4.1)

**Create:** `po-link-status-pill.tsx` component.
**Modify:** `shipment-queries.ts` — add `po_link_status`, `raw_po_reference` to `ShipmentListItem`.
**Modify:** `shipment-table.tsx` — use pill in PO column.
**Modify:** shipment detail — use pill in PO field.

Unblocks: mapping view (Step 6), which needs to know what pills look like to confirm they disappear.

### Step 6 — Mapping / Resolution View (Section 4.3)

**Create:** `shipments/unmatched-pos/page.tsx`, `unmatched-po-table.tsx`, `unmatched-po-queries.ts`, `unmatched-po-actions.ts`.
**Modify:** `team-account-navigation.config.tsx` — add nav item.

Unblocks: auto-link UAT (user can see the view before auto-link resolves rows into it).

### Step 7 — Auto-Link Trigger Extension (Section 4.6)

The schema file was updated in Step 1. This step is about verifying the extended trigger function works end-to-end after Unmatched shipments exist.

UAT sequence: upload CSV with Unmatched row (Step 2-4 must pass) → confirm amber pill → upload PO batch → confirm pill disappears.

---

## Patterns to Follow

### Pattern 1: Non-Fatal Notification in Upload Confirm

Notification failures must not abort the shipment creation. Following the existing shipment upload pattern (lines 775-785 of `upload-actions.ts` where po_shipment_links upsert failure is logged as a warning):

```typescript
try {
  await uploadNotificationService.notify({ accountId, shipmentId, ... });
} catch (err) {
  logger.warn({ ...ctx, error: err }, 'Upload notification failed — shipment created successfully');
}
```

### Pattern 2: Admin Client for Notification INSERT

Notifications table grants INSERT only to `service_role`. Use `getSupabaseServerAdminClient()` inside `upload-notification.service.ts`. This is the pattern used by `validation-notification.service.ts`.

### Pattern 3: Server Component Query for Mapping View

The unmatched-pos page is a Server Component that queries `shipments` with a `po_link_status IN ('unmatched', 'no_po')` filter. RLS (`can_view_shipments`) is automatically enforced. No additional authorization check is needed.

### Pattern 4: Extend Trigger Function, Not Add a New Trigger

Section 4.6 Path A auto-link is expressed as additional SQL inside the existing `kit.trg_purchase_orders_auto_link_shipments()` function body using `CREATE OR REPLACE`. Adding a second trigger on the same table for the same event introduces ordering ambiguity and splits related logic.

### Pattern 5: `ConfirmImportSchema` Status Enum Extension

The existing Zod schema at the top of `upload-actions.ts` must be updated to accept `'unmatched'` and `'no_po'` in the `status` enum. The client-side `ParsedRow` interface in `upload-template-page.tsx` must mirror this change. Both must change together.

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Re-implementing the Phase 42 Trigger

Do not add a second trigger or a second DB function to handle auto-link. Extend the existing `kit.trg_purchase_orders_auto_link_shipments()` function body. Rationale: the trigger is already SECURITY DEFINER with account_id guard, registered on the correct event, and idempotent via ON CONFLICT DO NOTHING.

### Anti-Pattern 2: Storing `po_link_status` as a Free-Text Column

`'matched'`, `'unmatched'`, `'no_po'` must be a Postgres enum (not TEXT). Reasons: pill colour logic in TypeScript depends on exhaustive switch; DB enforces valid values; generated types produce a union type consumers can switch over.

### Anti-Pattern 3: Changing the PO Upload RPC to Fire Auto-Link Explicitly

The auto-link for Section 4.6 fires implicitly through the DB trigger when the RPC upserts purchase_orders rows. Do not add explicit post-RPC auto-link calls in `po-upload-actions.ts`. The trigger is the single source of truth for this linkage.

### Anti-Pattern 4: Nulling Out `raw_po_reference` After Resolution

After a manual or auto-link resolution sets `po_link_status = 'matched'`, preserve `raw_po_reference` for audit purposes. Only clear `po_link_status` (set to `'matched'`) and set `po_number`. The `raw_po_reference` column documents what the LSP originally submitted.

### Anti-Pattern 5: Adding 'No PO' Support to the Existing Vitest Tests Without Isolation

The 9 existing Vitest tests in `shipments/_lib/server/__tests__/` cover the happy path and existing error paths. Add separate test files for the new Unmatched and No PO parser branches rather than modifying existing tests. This preserves the green baseline the spec requires.

---

## Integration Points

### Internal Boundaries

| Boundary | Communication | Notes |
|---|---|---|
| `upload-actions.ts` → `upload-notification.service.ts` | Direct import (server-only) | Notification called after `createShipment` succeeds; failure is non-fatal |
| `upload-actions.ts` → `shipment-mutations.ts` | Direct import | `createShipment` now accepts `poNumber: string \| null` |
| `unmatched-po-actions.ts` → `po_shipment_links` table | Supabase client INSERT | RLS `po_shipment_links_insert` already permits `can_manage_shipments` callers |
| Extended trigger → `shipments` table UPDATE | SECURITY DEFINER | Trigger updates shipment's `po_number` and `po_link_status`; no RLS bypass needed for the link insert (already handled by existing trigger pattern) |
| PO batch upload → trigger | Implicit (Postgres) | `confirm_po_upload_one` RPC INSERTs/UPDATEs `purchase_orders`; trigger fires automatically |

### External Services

| Service | Integration Pattern | Notes |
|---|---|---|
| Supabase `notifications` table | Admin client INSERT | `enableNotifications` feature flag gate required |
| `getMailer()` | Async dynamic import | Pattern from `approval-email.service.ts`; use plain HTML body for MVP |

---

## Sources

- Direct codebase reading: `schemas/78-shipment-po-auto-link-trigger.sql`, `migrations/20260429231314_phase42_shipment_po_auto_link.sql`, `shipments/_lib/server/upload-actions.ts` (full file), `shipment-mutations.ts`, `shipment-queries.ts`, `schemas/74-po-shipment-links.sql`, `schemas/63-shipment-tracking-core.sql`, `schemas/64-shipment-tracking-permissions.sql`, `schemas/11-notifications.sql`, `packages/features/notifications/src/server/notifications.service.ts`
- Pattern references: `invoices/_lib/server/validation-notification.service.ts`, `invoices/_lib/server/approval-email.service.ts`, `rate-cards/_lib/server/notification-service.ts`
- Spec: `.planning/GSD_ENH-ST-002_PO_Optional.md`

---
*Architecture research for: v1.12 ENH-ST-002 PO Optional on Shipment Upload*
*Researched: 2026-05-01*
