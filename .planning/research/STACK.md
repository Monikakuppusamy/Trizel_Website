# Technology Stack — v1.12 ENH-ST-002 PO Optional on Shipment Upload

**Project:** Trizel — v1.12 ENH-ST-002
**Researched:** 2026-05-01
**Branch:** feat/v1.12-enh-st-002-po-optional

---

## Verdict: No New Libraries Required

The existing stack is fully sufficient. Every v1.12 requirement can be satisfied by modifying existing code, extending existing schemas, and reusing existing framework primitives. Zero new npm dependencies. Zero new Supabase extensions.

---

## What the Existing Stack Already Provides

This section exists to prevent re-introduction of tools already present, and to make explicit what each v1.12 feature maps to.

| v1.12 Requirement | Existing Primitive | Location |
|---|---|---|
| Schema migration (drop NOT NULL, add column) | Supabase migration pipeline | `apps/web/supabase/migrations/` |
| `po_status` concept (Matched / Unmatched / No PO) | New enum on `shipments` table — no external lib needed | Schema SQL |
| Upload parser modification | TypeScript server action (no lib swap) | `upload-actions.ts` |
| Amber / grey state pills on Shipment List + Detail | `@kit/ui` Badge / existing Tailwind semantic classes | Already in use |
| Mapping / resolution view (search + assign) | Next.js App Router page + server action + `@kit/ui` combobox pattern | `po-autocomplete-combobox.tsx` reuse candidate |
| In-app notifications | `createNotificationsApi` → `notifications` table INSERT via service_role | `@kit/notifications/api` (EXISTS) |
| Email notifications | `getMailer()` + `@react-email/components` template | `@kit/mailers` + `packages/email-templates` (EXISTS) |
| Auto-link on PO upload (Section 4.6) | Modify existing trigger function OR add TS logic in `confirm_po_upload_one` RPC | Schema 78 + `76-purchase-orders-bulk-upload-rpc.sql` |
| Confident-single-match guard | Pure TypeScript comparison logic | No lib needed |
| Vitest tests for new parser paths | Vitest already wired | `apps/e2e` / existing test setup |

---

## Required Stack Changes

### 1. Schema — Two Surgical Migrations

**Migration A: Column changes on `shipments`**

```sql
-- Drop NOT NULL on po_number (required to import No-PO rows)
ALTER TABLE public.shipments ALTER COLUMN po_number DROP NOT NULL;

-- Add raw_po_reference staging column
ALTER TABLE public.shipments ADD COLUMN raw_po_reference TEXT;
```

Rationale: The spec (Section 4.5) requires `shipments.po_number` to accept NULL for the "No PO" state. The `raw_po_reference` column stores the LSP-submitted string verbatim for the "Unmatched" state so Lovisa sees what the forwarder typed.

Side effects to handle in the same migration:
- The `idx_shipments_po_number` index (`account_id, po_number`) will still work with NULLs in Postgres — no change needed. However, a partial index is worth adding: `CREATE INDEX IF NOT EXISTS idx_shipments_unresolved ON public.shipments(account_id) WHERE po_number IS NULL OR raw_po_reference IS NOT NULL;` to make the mapping view query fast.
- The trigger `kit.trg_purchase_orders_auto_link_shipments` in schema 78 joins `shipments.po_number` using `kit.normalize_po_number()`. That function is IMMUTABLE and `normalize_po_number(NULL)` returns NULL; `NULL = anything` is always false in Postgres, so No-PO rows are naturally excluded from the trigger's INSERT path. No trigger change required.
- The existing `createShipment` mutation in `shipment-mutations.ts` has `poNumber: string` (non-nullable) in `CreateShipmentInput`. This type signature must be updated to `poNumber: string | null` and the DB insert updated accordingly.

**Migration B: Add `po_link_status` enum and column on `shipments`**

```sql
CREATE TYPE public.shipment_po_link_status AS ENUM ('matched', 'unmatched', 'no_po');

ALTER TABLE public.shipments
  ADD COLUMN po_link_status public.shipment_po_link_status
  GENERATED ALWAYS AS (
    CASE
      WHEN po_number IS NOT NULL THEN 'matched'::public.shipment_po_link_status
      WHEN raw_po_reference IS NOT NULL THEN 'unmatched'::public.shipment_po_link_status
      ELSE 'no_po'::public.shipment_po_link_status
    END
  ) STORED;
```

Wait — a GENERATED ALWAYS column cannot be updated by application code, which is needed when manual mapping resolves an Unmatched row (Section 4.3). The status must reflect real-time assignment, not just a formula.

**Revised approach:** Use a plain non-generated column with a CHECK constraint and application-level enforcement:

```sql
CREATE TYPE public.shipment_po_link_status AS ENUM ('matched', 'unmatched', 'no_po');

ALTER TABLE public.shipments
  ADD COLUMN po_link_status public.shipment_po_link_status NOT NULL DEFAULT 'matched';
```

Parser sets this on INSERT; mapping view update sets it on resolve. The `matched` default is backward-compatible (all existing rows with a po_number are matched). Application code — not a DB trigger — owns the state machine because the transitions involve cross-table lookups (po_shipment_links) that go beyond what a single-table trigger can cleanly express.

The existing `po_status` enum (`draft/active/shipped/closed`) lives on `purchase_orders`, not `shipments`. The new `shipment_po_link_status` enum is a distinct concept on a different table — no collision.

Note: The spec uses "po_status" as a conceptual label in Section 4.5. In the actual schema, the column is named `po_link_status` on `shipments` to avoid confusion with the `po_status` enum that already exists on `purchase_orders`.

### 2. Upload Parser — `upload-actions.ts` Modifications

**File:** `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`

Three targeted changes. Nothing is deleted — only the hard-reject path is replaced with graceful fallback.

**Change A: Blank PO field → No PO state (currently: hard error at ~line 357)**

Current code pushes an `'error'` row with "PO Number is required". Replace with a new `'no_po'` row status that carries `poNumber: null` and `rawPoReference: null`.

**Change B: PO reference not found in `purchase_orders` → Unmatched state (currently: falls into the 'create' branch but with `purchaseOrderId: null`)**

The current batched lookup at ~line 597 leaves `purchaseOrderId: null` when no PO matches. In v1.11 this was acceptable because the trigger would link later. For v1.12, the parser must additionally record `rawPoReference: poNumber` (the LSP-submitted string) and set `po_link_status: 'unmatched'` on the new shipment.

**Change C: Confirmed PO match → Matched state**

When the batched lookup DOES find a PO, the row is `'create'` with a populated `purchaseOrderId`. The confirm path must also write `po_link_status: 'matched'` and leave `raw_po_reference: null`.

The `ConfirmImportSchema` Zod object and `ParsedRow` type both need the new fields: `rawPoReference: string | null` and `poLinkStatus: 'matched' | 'unmatched' | 'no_po'`.

`createShipment` in `shipment-mutations.ts` must accept `poNumber: string | null` and `rawPoReference: string | null` and `poLinkStatus: shipment_po_link_status`.

### 3. UI — Pills on Shipment List and Detail

**No new component library.** Use existing `Badge` from `@kit/ui/badge` (Shadcn-based) with Tailwind semantic classes.

- Amber `Unmatched`: `<Badge variant="outline" className="border-amber-500 text-amber-500">Unmatched</Badge>` — plus display of `raw_po_reference` adjacent to the badge.
- Grey `No PO`: `<Badge variant="secondary">No PO</Badge>`
- Both must appear in:
  - `shipment-table.tsx` (PO Number column renderer)
  - `[shipmentId]/page.tsx` detail header area

The `po_link_status` column is read from the `shipments` SELECT and drives the conditional render. No client state management needed — Server Component reads and passes the value as a prop.

### 4. Mapping / Resolution View — New Route

**New route:** `apps/web/app/home/[account]/shipments/unmatched/page.tsx`

This is a new page, not a new library. Pattern follows existing `shipments/page.tsx` (Server Component, `loadTeamWorkspace` + permission check, data fetch via `getSupabaseServerClient()`).

**Server action for resolve:** A new `resolveShipmentPoMapping` server action (in `shipment-mutations.ts` or a new `mapping-actions.ts`) that:
1. Validates the user has `shipments.manage` permission.
2. Inserts a row into `po_shipment_links`.
3. Updates `shipments` to set `po_number = resolvedPoNumber`, `po_link_status = 'matched'`, `raw_po_reference = NULL`.
4. Calls `revalidatePath` on the shipment list and detail pages.

**PO search in the assign UI:** Reuse the existing `po-autocomplete-combobox.tsx` component (already renders a searchable PO list). This is a Client Component — import it into the mapping view with a wrapper that calls the new resolve action on confirm.

**Nav link:** Add an "Unmatched POs" entry to the shipments section of `team-account-navigation.config.tsx`. The spec says "Shipments → Unmatched POs". Show a count badge when unresolved rows exist (server-side count passed as prop from the layout loader).

### 5. Notifications — Reuse ADDM1-R4 Framework

**In-app:** The `createNotificationsApi` (at `@kit/notifications/api`) already inserts into the `notifications` table. The Makerkit notification bell reads from this table. Usage:

```typescript
import { createNotificationsApi } from '@kit/notifications/api';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

// Inside confirmTemplateImport, after creating a No-PO or Unmatched shipment:
const adminClient = getSupabaseServerAdminClient();
const notificationsApi = createNotificationsApi(adminClient);

await notificationsApi.createNotification({
  account_id: accountId,
  type: 'warning',
  body: `Shipment imported with unresolved PO: "${rawPoReference ?? 'No PO provided'}". Action required.`,
  link: `/home/${accountSlug}/shipments/unmatched`,
  channel: 'in_app',
});
```

The `notifications` table RLS grants INSERT only to `service_role`. The standard client (authenticated) cannot insert; the admin client must be used server-side. This is the established pattern — the notification service already wraps this.

**Email:** Use `getMailer()` from `@kit/mailers` and a new React Email template `po-unmatched-alert.email.tsx` in `packages/email-templates/src/emails/`. This follows the exact pattern of `email.service.ts` in the invoices module. The template renders a "shipment(s) need PO mapping" message with a link to the mapping view.

No new email infrastructure. The `EMAIL_FROM` env var and `NEXT_PUBLIC_SITE_URL` are already in use.

The notification call is non-fatal — use the graceful-degrade pattern from Phase 42 (log error, do not rethrow).

### 6. Auto-Link on PO Batch Upload — Section 4.6

**Trigger approach (Phase 42 existing trigger) — insufficient for 4.6:**

The existing `kit.trg_purchase_orders_auto_link_shipments` trigger (schema 78) already fires on `purchase_orders` INSERT/UPDATE and creates `po_shipment_links` rows by matching `shipments.po_number = purchase_orders.po_number`. With `po_number` now nullable, `No PO` rows (NULL po_number) are naturally excluded (NULL equality is always false). `Unmatched` rows with a `raw_po_reference` are also excluded because the trigger joins on `s.po_number`, not `s.raw_po_reference`.

Section 4.6 requires:
- **Unmatched rows:** match `raw_po_reference` against newly uploaded `po_number` values.
- **No PO rows:** match via Container Number (`shipments.container_number`) or HBL Number (`shipments.shipment_number`) against PO record fields (if those fields exist on POs).

The existing trigger cannot handle either case because it only compares `s.po_number`. Two options:

**Option A — Extend the trigger in schema 78** to also join on `raw_po_reference`:
```sql
-- Additional INSERT for Unmatched rows
INSERT INTO public.po_shipment_links (account_id, purchase_order_id, shipment_id)
SELECT NEW.account_id, NEW.id, s.id
FROM public.shipments s
WHERE s.account_id = NEW.account_id
  AND s.raw_po_reference IS NOT NULL
  AND kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)
  AND NOT EXISTS (SELECT 1 FROM public.po_shipment_links l WHERE l.purchase_order_id = NEW.id AND l.shipment_id = s.id)
ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING;
```

For Container/HBL matching (No PO rows), the PO table would need container_number/hbl_number fields — which it currently lacks. Therefore No-PO auto-link via Container/HBL is **not implementable at the DB trigger level** without schema additions to `purchase_orders`.

**Option B (recommended) — Application-layer auto-link in `confirm_po_upload_one` RPC or the TypeScript confirm action**

After the PO upload confirms, the `confirmPoUploadAction` (in `apps/web/app/home/[account]/purchase-orders/upload/_lib/server/upload-actions.ts`) runs. Extend it with a post-confirm sweep:

1. Collect all `po_number` values from the just-uploaded batch.
2. Query `shipments` for rows where `raw_po_reference` normalizes to any of those po_numbers (Unmatched path).
3. For each, verify single confident match (exactly 1 shipment per po_number). If confident: write `po_shipment_links`, update `shipments.po_number`, clear `raw_po_reference`, set `po_link_status = 'matched'`. If ambiguous: leave as-is.
4. For No-PO rows: query `shipments` where `po_number IS NULL` AND (`container_number` or `shipment_number`) matches a field on the newly uploaded POs. This requires `purchase_orders` to carry container/HBL reference fields — check existing schema before building. If those fields don't exist, the Container/HBL path is deferred (spec allows this: "where those fields exist on both").
5. All of the above runs in the TypeScript server action — no new DB function required.

**Recommendation: Option B for v1.12.** It avoids a trigger modification (which requires schema file + migration + regression test for the existing trigger contract). The application layer can express the "confident single match" guard in plain TypeScript (check result array length === 1). The trigger handles the primary path (existing matched po_number); the TS sweep handles the new v1.12 paths.

The `confirm_po_upload_one` RPC (`76-purchase-orders-bulk-upload-rpc.sql`) is invoked per-PO inside a loop in the TypeScript confirm action. The sweep should run AFTER all POs are confirmed (not inside the loop) to get the full picture of newly uploaded po_numbers.

---

## What NOT to Add

| Tool / Approach | Why to Exclude |
|---|---|
| New npm packages for state management | Existing Server Components + React Query pattern handles mapping view |
| New Supabase extensions (pg_trgm etc.) | `ILIKE` or normalized string comparison is sufficient for the "raw_po_reference vs po_number" match |
| A dedicated "po_link_status events" table | `shipment_audit_log` already tracks field-level changes; write a row there on resolution |
| Background job / cron for auto-link | Synchronous post-upload sweep is fast enough at current Lovisa volumes (hundreds of rows, not millions) |
| Parallel notification system | `@kit/notifications/api` + `@kit/mailers` are the established ADDM1-R4 primitives |
| GraphQL or real-time subscriptions | Not needed; the mapping view is a pull model (user navigates to it) |
| Soft-delete for unresolved rows | Out of scope per PROJECT.md; no-PO rows stay until resolved or explicitly deleted |
| New permission enum values | Existing `shipments.manage` and `purchase_orders.manage` permissions cover all new operations |

---

## Trigger Interaction: Nullable `po_number` Safety Analysis

The existing trigger (`kit.trg_purchase_orders_auto_link_shipments`) fires on `purchase_orders` INSERT/UPDATE and queries:

```sql
WHERE s.po_number IS NOT NULL -- implicitly, because:
  AND kit.normalize_po_number(s.po_number) = kit.normalize_po_number(NEW.po_number)
```

`normalize_po_number(NULL)` returns NULL. `NULL = NULL` is FALSE in SQL (not TRUE). So No-PO shipments (po_number IS NULL) are automatically excluded from auto-linking via this trigger — no trigger modification required to handle that exclusion.

The Unmatched path (po_number IS NULL, raw_po_reference IS NOT NULL) also misses the trigger, which is correct: the trigger only links when the shipment already has a confirmed `po_number`.

---

## TypeScript Type Changes Required

| File | Change |
|---|---|
| `shipment-mutations.ts` | `CreateShipmentInput.poNumber: string` → `string \| null`; add `rawPoReference?: string \| null`; add `poLinkStatus?: 'matched' \| 'unmatched' \| 'no_po'` |
| `upload-actions.ts` | `ParsedRow` type: add `rawPoReference: string \| null`; extend `status` enum to include `'no_po'`; `ConfirmImportSchema` row type updated accordingly |
| Generated DB types | Re-run `pnpm supabase:web:typegen` after migrations |

All other type inference flows from the generated `Database` types. No manual interface declarations needed beyond what's listed above.

---

## Migration Sequencing

Two migrations required. They can be in a single migration file or two sequential ones.

1. **`drop_not_null_add_raw_po_reference_add_po_link_status`**
   - `ALTER TABLE public.shipments ALTER COLUMN po_number DROP NOT NULL;`
   - `ALTER TABLE public.shipments ADD COLUMN raw_po_reference TEXT;`
   - `CREATE TYPE public.shipment_po_link_status AS ENUM ('matched', 'unmatched', 'no_po');`
   - `ALTER TABLE public.shipments ADD COLUMN po_link_status public.shipment_po_link_status NOT NULL DEFAULT 'matched';`
   - Add partial index for unresolved shipments.
   - Backfill: all existing rows already have non-null `po_number`, so `po_link_status = 'matched'` default is correct — no backfill needed.

2. **Schema file update:** Update `schemas/63-shipment-tracking-core.sql` to reflect the column changes (schema file is the source of truth).

---

## Confidence Assessment

| Area | Confidence | Basis |
|---|---|---|
| Schema changes | HIGH | Direct inspection of `schemas/63-shipment-tracking-core.sql` and `78-shipment-po-auto-link-trigger.sql` |
| Upload parser modification points | HIGH | Read `upload-actions.ts` lines 340–635; hard-reject location confirmed at ~357 and ~597 |
| Notification framework reuse | HIGH | `@kit/notifications/api` and `@kit/mailers` confirmed operational (invoice module uses both) |
| Email template pattern | HIGH | `email.service.ts` and `packages/email-templates/src/index.ts` confirm pattern |
| Auto-link trigger safety (NULL behaviour) | HIGH | Postgres NULL semantics are deterministic |
| Option B auto-link sweep (TS post-upload) | MEDIUM | Logic is clear; exact location in PO upload confirm action to be verified during implementation |
| Container/HBL matching for No-PO rows | LOW | `purchase_orders` schema (`70-purchase-orders-core.sql`) not fully read — may or may not have container/HBL fields. Spec says "where those fields exist on both" — needs verification in Phase 43 |

---

## Sources

- Direct codebase inspection: `apps/web/supabase/schemas/63-shipment-tracking-core.sql`
- Direct codebase inspection: `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql`
- Direct codebase inspection: `apps/web/supabase/schemas/74-po-shipment-links.sql`
- Direct codebase inspection: `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (lines 340–635)
- Direct codebase inspection: `packages/features/notifications/src/server/api.ts`
- Direct codebase inspection: `packages/features/notifications/src/server/notifications.service.ts`
- Direct codebase inspection: `packages/email-templates/src/index.ts`
- Direct codebase inspection: `apps/web/app/home/[account]/invoices/_lib/server/email.service.ts`
- Spec: `.planning/GSD_ENH-ST-002_PO_Optional.md`
- Project context: `.planning/PROJECT.md`
