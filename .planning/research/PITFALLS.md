# Pitfalls Research

**Domain:** PO-Optional / Unmatched-Reference Graceful Import — Freight Logistics (Supabase + Next.js)
**Milestone:** v1.12 ENH-ST-002
**Researched:** 2026-05-01
**Confidence:** HIGH (drawn from project source code, schema files, and documented post-ship corrections from v1.10 and v1.11)

---

## Critical Pitfalls

### Pitfall 1: Dropping NOT NULL on `shipments.po_number` Without a Backfill-First Migration Order

**What goes wrong:**
The migration drops `NOT NULL` on `shipments.po_number` in a single step against a populated table that has rows (Dev/QA/Prod all have live shipment data). The `ALTER TABLE … ALTER COLUMN … DROP NOT NULL` is safe in Postgres but if the phase also adds the new `raw_po_reference TEXT` column AND any trigger or function that references `po_number` calls `kit.normalize_po_number(s.po_number)` without a NULL guard, the trigger will NULL-propagate silently on the first upload of a "No PO" row — `upper(trim(NULL))` returns NULL in SQL, which means the auto-link trigger in schema 78 will try to match `normalize_po_number(NULL) = normalize_po_number(NEW.po_number)` and produce no rows rather than erroring, masking the state transition entirely.

**Why it happens:**
The existing trigger `trg_purchase_orders_auto_link_shipments` (schema 78) joins `shipments s` on `kit.normalize_po_number(s.po_number) = kit.normalize_po_number(NEW.po_number)`. Once `po_number` is nullable, any "No PO" shipment with `po_number IS NULL` silently satisfies `NULL = anything → FALSE` — no crash, no link, no feedback. Developers assume it "just works" because there's no error.

**How to avoid:**
Migration must be sequenced as three atomic steps in this exact order:
1. `ALTER TABLE public.shipments ADD COLUMN raw_po_reference TEXT;` — add new column first (no constraint change yet).
2. `ALTER TABLE public.shipments ALTER COLUMN po_number DROP NOT NULL;` — relax constraint after new column is confirmed present.
3. Replace or guard the trigger to short-circuit when `s.po_number IS NULL`:
```sql
-- Inside kit.trg_purchase_orders_auto_link_shipments(), add at top:
if NEW.po_number is null then
  return NEW;
end if;
```
Do not split these steps across separate migrations or phases — schema drift between Dev/QA/Prod is exactly the failure mode that v1.10 SAVE-01 demonstrated.

**Warning signs:**
- After migration, uploading a No-PO row with a matching container number does not create a `po_shipment_links` row even when the PO exists.
- `SELECT po_number FROM shipments WHERE po_number IS NULL` returns rows with no corresponding `po_shipment_links` rows after a PO upload that should have auto-linked.

**Phase to address:** Schema migration phase (first sub-phase of Phase 43). Migration must be reviewed before the parser change is written.

---

### Pitfall 2: Conflating "Unmatched" and "No PO" into a Single NULL State

**What goes wrong:**
The parser is changed so that both cases — LSP submitted a PO reference that doesn't exist in the system, AND LSP left the PO field blank — store `NULL` in `shipments.po_number` with no distinguishing marker. The UI then shows the same grey "No PO" pill for both states. Lovisa cannot identify which rows have a rogue reference to investigate vs which rows genuinely have no PO, making the mapping view useless.

**Why it happens:**
The simplest parser change is `if (!poNumber) → set po_number = null`. Developers apply the same null assignment to both the blank-field branch and the "PO not found" branch because both "failed to match a PO." The `raw_po_reference` column is either not added to the schema first, or the parser is written before the migration is applied so the column doesn't exist in the TypeScript types.

**How to avoid:**
Enforce strict dual-state semantics at the parser level:
- Blank PO field: `po_number = null`, `raw_po_reference = null`, state = `No PO`.
- PO reference provided but not in system: `po_number = null`, `raw_po_reference = rawPoValue` (the exact string from the CSV), state = `Unmatched`.

The `raw_po_reference` column must be non-null for Unmatched rows — this is the distinguishing invariant. A DB CHECK constraint is the right guard: `CHECK (po_number IS NOT NULL OR raw_po_reference IS NOT NULL OR (po_number IS NULL AND raw_po_reference IS NULL))` is not strict enough; the invariant must be enforced at the application layer in the parser branch, not by a constraint alone.

The `ParsedRow` TypeScript type in `upload-actions.ts` must gain a `poState: 'matched' | 'unmatched' | 'no_po'` discriminant so the confirm step cannot accidentally treat Unmatched as No PO.

**Warning signs:**
- `SELECT COUNT(*) FROM shipments WHERE po_number IS NULL AND raw_po_reference IS NULL` equals the total of both Unmatched + No PO rows rather than only No PO rows.
- The mapping view shows no rows with a "raw LSP reference" column populated.
- UI renders amber and grey pills interchangeably for rows that should differ.

**Phase to address:** Parser change phase. The `ParsedRow` discriminant and `raw_po_reference` handling must be specified in the plan before any code is written.

---

### Pitfall 3: Auto-Link Trigger Creating Ambiguous Links via raw_po_reference Normalization Mismatch

**What goes wrong:**
The Section 4.6 auto-link logic runs after a PO batch upload. It matches `raw_po_reference` against `po_number` on the new PO rows. The matching is done with a raw string comparison in TypeScript (e.g., `rawPoReference === po.po_number`) while the existing Phase 42 trigger uses `kit.normalize_po_number()` (upper + trim) in SQL. An LSP submits `  po-1234 ` (with leading space and lowercase) — the `raw_po_reference` stored is the exact untrimmed value from the CSV. The TypeScript auto-link query looks for `po_number = '  po-1234 '` and finds zero rows. The match is missed. Alternatively, if normalization is applied inconsistently, a different raw string matches multiple POs (ambiguous match) and the auto-link fires incorrectly.

**Why it happens:**
The Phase 42 normalize function is defined in SQL (`kit.normalize_po_number(text) = upper(trim(po))`). It has no TypeScript mirror documented in the codebase yet. The schema 78 comment says "Three callsites — same rule everywhere" but the third callsite (the auto-link query in the confirm action) is not yet implemented. When Phase 43 implements the auto-link, developers write the TypeScript comparison without consulting the SQL definition.

**How to avoid:**
Extract the normalization rule into a shared TypeScript constant that mirrors the SQL exactly:
```typescript
// apps/web/lib/utils/normalize-po-number.ts
export function normalizePoNumber(po: string): string {
  return po.trim().toUpperCase();
}
```
All three callsites must use this function: (1) the SQL trigger, (2) the upload-parser when storing `raw_po_reference` (store normalized form OR store raw and normalize at query time — pick one and be consistent), (3) the auto-link resolution query. The auto-link SQL query must use `kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)` — not a TypeScript-side string comparison.

The "confident match" rule for auto-link must be enforced at the SQL level: a subquery returns COUNT, and only if COUNT = 1 does the link get created. Never auto-link when COUNT > 1.

**Warning signs:**
- Auto-link never fires even when LSP po reference clearly matches a newly uploaded PO.
- `po_shipment_links` gains rows for shipments with `raw_po_reference` that visually match a PO but differ in case or whitespace.

**Phase to address:** Auto-link implementation phase (Section 4.6). Must be reviewed in the same plan as the migration, not treated as a "just add a query" afterthought.

---

### Pitfall 4: NOT NULL Backfill Ordering — Historical Rows Blocking Migration on QA/Prod

**What goes wrong:**
Dev has only seed data. QA and Prod have real shipment rows all with a non-null `po_number`. The migration drops NOT NULL and adds `raw_po_reference`. This works cleanly. But a follow-on index added for performance — `CREATE INDEX idx_shipments_po_state ON public.shipments(account_id) WHERE po_number IS NULL` — assumes the new schema is already applied. If the migration is run out of order on QA (schema drift from the two-push problem v1.11 encountered), the partial index creation fails because Postgres re-reads the table with the old constraint still active in the catalog. Symptom: index creation succeeds on Dev, fails silently on QA, query planner falls back to seq scan on Unmatched rows.

**Why it happens:**
The three-environment manual push pipeline (Dev → QA → Prod, deferred to user per memory rules) means each push is a separate event. If a hotfix lands between the Phase 43 migration on Dev and the push to QA, schema drift accumulates. The pattern from v1.11 was "two re-pushes before idempotency was clean" — the same risk applies here.

**How to avoid:**
Write the migration to be fully idempotent with explicit guards:
```sql
-- Idempotent NULL constraint drop
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'shipments' AND column_name = 'po_number'
      AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE public.shipments ALTER COLUMN po_number DROP NOT NULL;
  END IF;
END $$;

-- Idempotent column add
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS raw_po_reference TEXT;
```
No index should be in the same migration as the constraint change — keep them in a second migration so partial failures are recoverable without re-applying the constraint drop.

**Warning signs:**
- `\d shipments` on QA shows `po_number` as `NOT NULL` while Dev shows it as nullable.
- `\d shipments` on QA is missing the `raw_po_reference` column entirely.
- Upload of a No-PO CSV row on QA returns a Postgres constraint violation rather than the expected graceful import.

**Phase to address:** Schema migration phase. Migration must be tested for idempotency locally (`pnpm --filter web supabase migration up` twice in a row) before user runs it on Dev.

---

### Pitfall 5: Vitest Test Regression — Parser Branch Logic Breaking Happy Path

**What goes wrong:**
The 9/9 passing Vitest tests in `upload-actions.upsert.test.ts` all seed `purchase_orders` with a matching `po_number` and expect the "create" or "update" branch to fire. When the parser is modified to handle the Unmatched/No PO branches, a naive implementation adds early-continue paths that accidentally short-circuit the existing PO-lookup sequence. Specifically: if the blank-check (`if (!poNumber)`) is reordered to occur before the batched PO lookup instead of after, rows with a valid PO number that happens to trim to empty (e.g., cells containing only spaces) get routed to "No PO" instead of "error", silently altering the happy-path count assertions.

**Why it happens:**
The current parser at line 356–369 of `upload-actions.ts` handles blank `poNumber` with `status: 'error'`. Phase 43 changes this to `status: 'no_po'`. The test mock for the blank-poNumber case currently expects `status: 'error'`. If the test file is not updated in the same commit as the parser change, CI passes locally (because the test for the blank case is the one that changed expectation) but the 9 pre-existing tests that rely on specific `errorCount` summaries break.

**How to avoid:**
Before touching the parser:
1. Run `pnpm test` and confirm 9/9 green as a baseline.
2. Add new test cases for Unmatched and No PO branches to the test file first (they will be red).
3. Change the parser branch logic.
4. Confirm new tests go green and the 9 original tests remain green.
5. Update any test that asserted `status: 'error'` for blank PO to assert `status: 'no_po'` — this is an intentional contract change, not a regression.

The `ConfirmImportSchema` in the server action's Zod schema must be extended to accept the new `poState` discriminant before the tests run, otherwise Zod parse will throw and the test will fail with a confusing schema error rather than an assertion error.

**Warning signs:**
- `pnpm test` reports a Zod parse error (`Expected 'update' | 'create', received 'no_po'`) rather than an assertion mismatch.
- `errorCount` in summary assertions is wrong by the number of blank-PO rows in the test fixture.
- The `purchaseOrderId` field on Unmatched rows is asserted as `null` in old tests but the new parser sets it to something non-null.

**Phase to address:** Parser change phase. New tests must be written before the parser is modified — test-first discipline prevents this class of regression.

---

### Pitfall 6: Notification Flood on Bulk Upload

**What goes wrong:**
The spec (Section 4.4) requires an in-app notification when a shipment imports in Unmatched or No PO state. If the notification INSERT happens inside the per-row confirm loop, a CSV with 37 Unmatched rows creates 37 separate notification rows in `public.notifications`. The Lovisa admin opens the notification panel and sees 37 "Unresolved shipment" alerts — one per row — with no aggregation. The notification bell count shows "37+". This is a UX failure and also potentially a performance issue if the `supabase_realtime` publication fires 37 real-time events to the browser.

**Why it happens:**
The simplest implementation inserts a notification inside the `for` loop that iterates over rows. The notifications schema (schema 11) has no deduplication — it is append-only with no UNIQUE constraint on (account_id, type, body) and no batching mechanism.

**How to avoid:**
Insert a single aggregated notification after the entire batch confirms, not per row:
```typescript
// After confirm loop completes:
const unmatchedCount = confirmedRows.filter(r => r.poState === 'unmatched').length;
const noPOCount = confirmedRows.filter(r => r.poState === 'no_po').length;

if (unmatchedCount + noPOCount > 0) {
  await client.from('notifications').insert({
    account_id: accountId,
    type: 'warning',
    body: `${unmatchedCount + noPOCount} shipment(s) imported with unresolved PO references (${unmatchedCount} Unmatched, ${noPOCount} No PO). Review in the Mapping view.`,
    link: `/${accountSlug}/shipments/unmatched`,
    channel: 'in_app',
  });
}
```
The email notification (ADDM1-R4 framework) must also be a single batched email, not one email per row — confirm with the email infrastructure owner before implementation.

**Warning signs:**
- After uploading a 10-row CSV with all Unmatched, the notification badge shows "10" rather than "1".
- The `notifications` table has one row per shipment row rather than one row per upload event.
- Realtime subscription in the browser fires 10 rapid-succession events causing notification panel to re-render 10 times.

**Phase to address:** Notification implementation phase. The aggregation rule must be in the plan spec, not discovered in code review.

---

### Pitfall 7: Trigger Recursion — PO Upload Triggers Shipment Update Triggers Another Notification

**What goes wrong:**
The Phase 42 trigger `trg_purchase_orders_auto_link_shipments` fires AFTER INSERT OR UPDATE OF po_number on `purchase_orders`. In Phase 43, when the auto-link resolves an Unmatched shipment, the resolution path UPDATEs `shipments.po_number` (from NULL to the matched PO number) and also UPDATEs `shipments.raw_po_reference` (from the raw LSP value to NULL). If a future trigger is added to `shipments` that fires on UPDATE of `po_number` (e.g., to generate a "PO linked" notification or audit log entry), and that trigger in turn INSERTs into `purchase_orders` or updates something that touches `purchase_orders`, Postgres will re-fire the Phase 42 trigger — creating a trigger chain.

In the current schema, the Phase 42 trigger is AFTER INSERT OR UPDATE OF po_number ON purchase_orders — it does NOT fire on shipments UPDATE. So the current architecture is safe. The pitfall is that Phase 43 might add a shipments UPDATE trigger for notifications/audit, and if that trigger modifies `purchase_orders`, the chain closes.

**Why it happens:**
The Phase 43 auto-link confirm action will UPDATE `shipments SET po_number = $matched, raw_po_reference = NULL`. If a notification trigger is added to shipments on UPDATE, it runs. If that notification trigger inadvertently touches purchase_orders (e.g., updating a `linked_shipment_count` denormalized column), the Phase 42 trigger fires again on that PO UPDATE, scans shipments for more matches, and the loop may continue. Postgres does not limit trigger depth by default (max recursion is controlled by `max_stack_depth`, not a trigger-specific guard).

**How to avoid:**
- Do NOT add triggers to `shipments` that modify `purchase_orders`. Keep trigger topology unidirectional: `purchase_orders → po_shipment_links` (Phase 42 trigger), never `shipments → purchase_orders`.
- If a notification trigger is needed on shipments UPDATE, insert into `notifications` only (which has no triggers attached per schema 11 — it uses `supabase_realtime` publication, not a trigger chain).
- Guard the Phase 42 trigger with an explicit cycle-break condition if it ever needs to be extended:
```sql
-- At top of kit.trg_purchase_orders_auto_link_shipments():
if pg_trigger_depth() > 1 then
  return NEW;
end if;
```

**Warning signs:**
- `po_shipment_links` gains duplicate rows (caught by the UNIQUE constraint + ON CONFLICT DO NOTHING, so no crash, but unexpected link count).
- Server CPU spikes to 100% during PO batch upload — all queries queued behind a recursive trigger chain.
- `pg_trigger_depth()` returns > 1 in a trigger test.

**Phase to address:** Auto-link implementation phase. The trigger topology diagram must be drawn in the plan before any trigger function is modified.

---

### Pitfall 8: RLS Blocking the Mapping/Resolution UI

**What goes wrong:**
The mapping view (Section 4.3) allows a Lovisa admin to SELECT all shipments in Unmatched or No PO state and UPDATE them to set `po_number` and clear `raw_po_reference`. The SELECT is covered by `shipments_select` RLS: `has_permission('shipments.view') OR has_role_on_account(account_id)`. The UPDATE is covered by `shipments_update`: `can_manage_shipments(account_id)`. If the Lovisa admin user has `shipments.view` but not `shipments.manage`, they can SEE the unresolved rows but cannot resolve them — the confirm button appears to fire but the UPDATE is silently blocked by RLS (PostgREST returns 0 rows affected, not an error).

Additionally, the `po_shipment_links` INSERT policy (schema 74) requires `can_manage_purchase_orders(account_id) OR can_manage_shipments(account_id)`. If the resolution UI creates the `po_shipment_links` row client-side rather than via a server action that runs as the user's session, the RLS applies to the authenticated session — which is correct. But if a SECURITY DEFINER function is used for the resolution (to avoid having to grant the user extra permissions), it bypasses RLS entirely and must include an explicit account_id guard.

**How to avoid:**
- Verify the Lovisa admin role has `shipments.manage` permission before the mapping view is built. Use the existing `has_permission` RPC check in the server action, not a role name string check.
- Build the resolution as a server action (not a client-side Supabase call) so the exact permissions needed can be audited in one place.
- If a SECURITY DEFINER resolution function is used, it MUST validate `account_id = (SELECT account_id FROM shipments WHERE id = $shipment_id)` before performing any UPDATE.
- The `shipments_update` RLS uses `USING` and `WITH CHECK` on `can_manage_shipments(account_id)`. The resolution UPDATE must pass both clauses — ensure the test role used for mapping UAT has `shipments.manage` in its permission set.

**Warning signs:**
- The mapping view loads correctly (SELECT works) but "Confirm" button shows a success toast with 0 rows resolved.
- `EXPLAIN` on the UPDATE in psql with `SET ROLE = '<test_user_id>'` returns a RLS filter that excludes the target row.
- The `po_shipment_links` row is created but `shipments.po_number` remains NULL after resolution.

**Phase to address:** Mapping view implementation phase. Add a permission check assertion to the resolution server action as the first line before any DB calls.

---

### Pitfall 9: Parser Treats `raw_po_reference` as User-Facing Display Label (Raw vs. Normalized Reference Confusion)

**What goes wrong:**
The UI spec (Section 4.3) says: "View the raw PO reference submitted by the LSP." This is the verbatim string from the CSV, including any LSP-specific casing, prefix, or trailing spaces. If the parser normalizes the value before storing it in `raw_po_reference` (e.g., applies `normalizePoNumber()` to strip spaces and uppercase before storing), Lovisa sees "PO-1234" when the LSP submitted "po-1234 " — they lose the diagnostic information needed to identify why the match failed in the first place.

Conversely, if `raw_po_reference` stores the exact raw value AND the auto-link query does a raw string comparison (`raw_po_reference = po_number`), a match that would succeed after normalization will be missed.

**Why it happens:**
Two conflicting requirements: "store what the LSP submitted" (diagnostic fidelity) and "match correctly" (normalization). Developers satisfy the first requirement by storing the raw string, then forget to normalize at query time.

**How to avoid:**
Store the verbatim raw string in `raw_po_reference` — this is the display value Lovisa needs to see. All matching logic (auto-link query and manual resolution search) must apply `kit.normalize_po_number()` at query time:
```sql
-- In auto-link resolution:
WHERE kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)
```
Never store a pre-normalized value in `raw_po_reference`. The column name "raw" is the contract: it is the verbatim LSP input.

**Warning signs:**
- `raw_po_reference` values in the DB are all uppercase and trimmed (normalized), rather than matching the original CSV cell content exactly.
- Auto-link matches PO references that differ only in case/whitespace on Dev but fails on QA because a different normalization path was applied.
- The mapping view "raw reference" column shows identical-looking values to the `po_number` column on matched POs.

**Phase to address:** Parser change phase and auto-link phase. The invariant ("raw = verbatim, normalize at query time") must be stated explicitly in the plan spec.

---

### Pitfall 10: Cross-Environment Schema Drift on `po_number` Index After Nullable Change

**What goes wrong:**
Schema 63 declares `create index if not exists idx_shipments_po_number on public.shipments(account_id, po_number)`. This index was created when `po_number` was NOT NULL. After Phase 43 makes it nullable, the index continues to work correctly for non-null values but any query that filters `WHERE po_number IS NULL` (e.g., the mapping view fetching Unmatched/No PO shipments) cannot use this index — it requires a partial index `WHERE po_number IS NULL` or a full index on `(account_id, po_number NULLS LAST)`. If this partial index is not added in the migration, the mapping view performs a full table scan on every load. This is invisible in Dev (few rows) but noticeable in Prod (hundreds of shipments).

Additionally, the v1.10 lesson: when an index was added in a schema file without a corresponding migration, the index existed in Dev (rebuilt from schemas) but not in QA/Prod (which only apply migrations). If Phase 43 adds the new index only to `63-shipment-tracking-core.sql` without adding it to the migration file, QA and Prod will be missing it.

**How to avoid:**
Any new index must appear in BOTH the schema file AND the migration file. For the mapping view query pattern:
```sql
-- In the Phase 43 migration file:
CREATE INDEX IF NOT EXISTS idx_shipments_unresolved
  ON public.shipments(account_id, created_at DESC)
  WHERE po_number IS NULL;
```
The schema file (`63-shipment-tracking-core.sql`) must also receive this index definition so the schema stays the source of truth for future developers.

**Warning signs:**
- The mapping view loads in < 50ms on Dev but takes > 2s on QA with a larger dataset.
- `EXPLAIN ANALYZE` on the mapping view query shows `Seq Scan on shipments` rather than `Index Scan`.
- `\d shipments` on QA is missing the `idx_shipments_unresolved` index that exists on Dev.

**Phase to address:** Schema migration phase. Add the partial index in the same migration as the NOT NULL drop.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Storing `raw_po_reference` pre-normalized | Simpler auto-link query (no normalize() call needed) | Diagnostic fidelity lost; Lovisa cannot see what LSP submitted | Never — the raw column name is the contract |
| Single notification per row in bulk upload | Trivial implementation in the per-row loop | 37 notifications for a 37-row upload; notification bell spam | Never — batch notification is required |
| TypeScript string comparison instead of SQL normalize for auto-link | Avoids writing SQL | Normalization mismatch with Phase 42 trigger; missed matches | Never — SQL normalize function must be the single source of truth |
| Combining Unmatched + No PO into a single null state | Half the schema complexity | Mapping view cannot distinguish actionable (Unmatched) from structural (No PO) | Never — spec explicitly requires two distinct states |
| Skipping the partial index on `po_number IS NULL` | Faster to ship | Full table scan on mapping view query as Prod data grows | Acceptable only for v1.12 UAT if dataset < 100 rows; add in follow-up patch |
| Adding resolution logic via SECURITY DEFINER without explicit account_id guard | Bypass RLS complexity | Any authenticated user can resolve any account's shipments | Never — CLAUDE.md explicitly prohibits SECURITY DEFINER without access validation |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Phase 42 trigger + nullable `po_number` | Trigger joins on `normalize_po_number(s.po_number)` — NULL propagates silently | Add `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;` guard at top of trigger function |
| `po_shipment_links` INSERT RLS | Resolution server action runs as authenticated user with only `shipments.manage` — INSERT into `po_shipment_links` requires `can_manage_purchase_orders` OR `can_manage_shipments` — the OR clause (Phase 42 addition) covers it, but only if it's deployed in all environments | Confirm schema 74 RLS update is present in all three environments before mapping view goes live |
| Notification system (`public.notifications`) | INSERT requires `service_role` grant — `grant insert on notifications to service_role` exists but `authenticated` role cannot INSERT (schema 11 line 56) | Resolution server action must use `getSupabaseServerClient()` for the notification INSERT (which runs as service_role in server context), NOT a client-side Supabase call |
| `confirm_po_upload_one` RPC (schema 76) | Phase 43 auto-link on PO upload fires via the Phase 42 trigger — the RPC already calls INSERT INTO purchase_orders which fires the trigger — no additional code needed in the RPC for the Phase 42 match path | Only add auto-link logic for the NEW Phase 43 path: matching `raw_po_reference` against newly uploaded PO numbers (the Phase 42 trigger handles the `po_number`-on-shipment path) |
| Vitest mock of Supabase client | Current mock in `upload-actions.upsert.test.ts` does not have a `raw_po_reference` column in its in-memory `shipments` store | Add `raw_po_reference: null` to every mock shipment row before running tests — otherwise the mock will return undefined for the column and TypeScript strict mode will catch it |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Per-row PO lookup in the parse loop (already present at line 373) with 37 rows = 37 sequential SELECT queries | Upload parse takes > 5s for 37-row CSV on QA | Phase 42 already implemented the batched lookup pattern — ensure Phase 43 parser changes do not reintroduce per-row queries for the new Unmatched/No PO branches | At ~50 rows without batching |
| Missing partial index on `WHERE po_number IS NULL` | Mapping view query performs seq scan | Add `CREATE INDEX IF NOT EXISTS idx_shipments_unresolved ON shipments(account_id, created_at DESC) WHERE po_number IS NULL` in the migration | At ~500 rows in Prod |
| Row-level trigger on every PO INSERT during bulk PO upload | Phase 42 trigger fires once per PO row in the `confirm_po_upload_one` RPC loop — with 100 POs uploaded at once, trigger fires 100 times, each scanning all shipments with `raw_po_reference` matching | Acceptable for current volumes (Lovisa uploads 10-50 POs at a time); document as a watch-out for statement-level trigger optimization if batch sizes exceed 200 | At ~200 POs per upload batch |
| Notification realtime events on bulk upload | 37 realtime events if notification is per-row | Single aggregated notification insert after batch confirm | At ~10 rows if per-row |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| SECURITY DEFINER resolution function without account_id guard | Any authenticated user in any account can resolve any other account's Unmatched shipments | If SECURITY DEFINER is used, first line must be: `IF NOT public.can_manage_shipments(target_account_id) THEN RAISE EXCEPTION 'Access denied'; END IF;` |
| Storing raw LSP input in `raw_po_reference` without length cap | LSP could submit a 50,000-character PO reference string | Add `CHECK (char_length(raw_po_reference) <= 100)` or use `varchar(100)` for the column type to match the existing `po_number varchar(50)` pattern |
| Resolution UI that accepts any `po_number` string from the client | Client-side injection of arbitrary PO numbers into the resolution form | Server action must validate the submitted `po_number` exists in `purchase_orders` for the same `account_id` before applying the update |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Amber "Unmatched" pill shown without the raw LSP reference alongside it | Lovisa sees an amber pill but cannot identify what string the LSP submitted — cannot investigate the mismatch | Display `raw_po_reference` as secondary text under the pill on both the shipment list (truncated) and shipment detail (full) |
| Grey "No PO" pill is too subtle — same colour as other secondary badges in the UI | Lovisa does not notice the No PO rows that need resolution | "No PO" pill should use the existing grey badge style but with a distinct icon (e.g., a question mark) to make it scannable |
| "Unmatched POs" nav link not visible until the user has unresolved rows | Lovisa cannot find the mapping view on first encounter | The nav link should always be visible but can show a count badge (e.g., "Unmatched POs (12)") — hide-if-zero is a valid alternative but must be confirmed with Nagi |
| Mapping view confirmation does not show which PO was linked | After resolving, Lovisa cannot verify the correct PO was applied without navigating to the shipment detail | Show the selected PO number in the success state / toast: "Shipment linked to PO-1234" |
| i18n key for "No PO" pill renders as raw key on first render | The `<Trans>` component falls back to the raw key string if the namespace is not loaded | Ensure `purchase-orders` or a new `shipments` i18n namespace is loaded in `defaultI18nNamespaces` in `i18n.settings.ts` before the pill component is used |

---

## "Looks Done But Isn't" Checklist

- [ ] **NOT NULL drop:** Verify `\d shipments` on Dev shows `po_number` as nullable and `raw_po_reference` column exists BEFORE writing any parser code.
- [ ] **Trigger NULL guard:** Confirm `kit.trg_purchase_orders_auto_link_shipments()` has a `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;` guard added — not just "it probably won't cause errors."
- [ ] **Dual state stored:** Query `SELECT id, po_number, raw_po_reference FROM shipments WHERE po_number IS NULL` after a test upload — confirm Unmatched rows have `raw_po_reference IS NOT NULL` and No PO rows have `raw_po_reference IS NULL`.
- [ ] **Vitest 9/9 still green:** Run `pnpm test` after EVERY parser change, not just at the end of the phase. Each intermediate change can silently break a test.
- [ ] **Notification count:** After uploading a 5-row all-Unmatched CSV, confirm `SELECT COUNT(*) FROM notifications WHERE account_id = $x ORDER BY created_at DESC LIMIT 1` returns 1 row, not 5.
- [ ] **Auto-link confident-match-only:** Upload a PO whose `po_number` partially matches two different `raw_po_reference` values — confirm neither gets auto-linked and both appear in the mapping view.
- [ ] **Resolution RLS:** Test the mapping view confirm action with a user whose role has `shipments.view` but NOT `shipments.manage` — confirm a 403-equivalent error is returned, not a silent 0-rows-affected.
- [ ] **i18n keys present:** Verify the `purchase-orders` (or whichever namespace hosts the new pill labels) JSON file contains keys for `unmatched`, `noPo`, and any mapping view strings — run the app in dev and confirm no raw key strings render.
- [ ] **Migration idempotency:** Apply the migration twice locally and confirm no error on the second application.
- [ ] **QA schema parity:** After pushing to QA, run `\d shipments` on the QA Supabase instance and compare with Dev — confirm `po_number nullable`, `raw_po_reference` column, and `idx_shipments_unresolved` partial index all exist.

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Conflated Unmatched/No PO state in Prod (both stored as NULL/NULL) | HIGH | Add a `po_resolution_state` text column to distinguish states retroactively; backfill based on upload history in `po_upload_history` if available; requires another migration and re-upload of affected rows |
| Trigger recursion detected in Prod | HIGH | Immediate: `DROP TRIGGER IF EXISTS <new_trigger> ON shipments;` — no data loss since triggers are side effects; then fix and re-deploy |
| 37 notification flood in Prod | LOW | Mark all notifications dismissed via `UPDATE notifications SET dismissed = true WHERE body LIKE '%unresolved PO%' AND created_at > $upload_time`; then deploy the aggregated notification fix |
| Normalization mismatch causing missed auto-links | MEDIUM | Run a one-time SQL script to re-attempt auto-link using normalized comparison on all existing `raw_po_reference` rows; requires DBA review before running in Prod |
| Mapping view blocked by RLS for Lovisa admin | LOW | Confirm admin user has `shipments.manage` permission via `SELECT * FROM role_permissions WHERE permission = 'shipments.manage'`; seed permission if missing |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| NOT NULL backfill ordering / migration sequencing (Pitfall 1, 4, 10) | Schema migration sub-phase (first action in Phase 43) | `\d shipments` shows nullable `po_number`, `raw_po_reference` column, and partial index on Dev before any parser code is written |
| Dual-state conflation (Pitfall 2) | Parser change sub-phase | Query: `SELECT COUNT(*) FROM shipments WHERE po_number IS NULL AND raw_po_reference IS NOT NULL` = Unmatched count, `raw_po_reference IS NULL` = No PO count — confirm these are non-overlapping |
| Normalization mismatch in auto-link (Pitfall 3, 9) | Auto-link implementation sub-phase | Unit test: `normalizePoNumber('  po-1234 ') === 'PO-1234'`; integration test: upload PO with mixed-case number, confirm auto-link fires for an Unmatched shipment with the same reference in different case |
| Vitest regression (Pitfall 5) | Parser change sub-phase | `pnpm test` must pass 9/9 original tests + new Unmatched/No PO tests before the sub-phase is closed |
| Notification flood (Pitfall 6) | Notification implementation sub-phase | Upload 10-row all-Unmatched CSV; assert exactly 1 notification row created in `notifications` table |
| Trigger recursion (Pitfall 7) | Auto-link implementation sub-phase | Add `pg_trigger_depth() <= 1` assertion to any new trigger function; manual test: upload PO batch while Unmatched rows exist — confirm no CPU spike and `po_shipment_links` row count equals number of confident matches only |
| RLS blocking resolution UI (Pitfall 8) | Mapping view implementation sub-phase | Server action test with `shipments.view`-only role must return permission error; test with `shipments.manage` role must succeed |
| Cross-environment schema drift (Pitfall 4, 10) | QA push step | `\d shipments` comparison script run on QA before UAT begins |

---

## Sources

- Project codebase: `apps/web/supabase/schemas/63-shipment-tracking-core.sql` — confirms `po_number varchar(50) not null` current state
- Project codebase: `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — Phase 42 trigger implementation and NULL propagation risk
- Project codebase: `apps/web/supabase/schemas/74-po-shipment-links.sql` — RLS policies including Phase 42 OR clause for `can_manage_shipments`
- Project codebase: `apps/web/supabase/schemas/65-shipment-tracking-rls-policies.sql` — shipments UPDATE requires `can_manage_shipments`, not just view
- Project codebase: `apps/web/supabase/schemas/11-notifications.sql` — `authenticated` cannot INSERT notifications; `service_role` can
- Project codebase: `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` — existing parser branch structure and Zod schema
- Project codebase: `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts` — 9/9 Vitest test structure
- Milestone history: `PROJECT.md` — v1.10 SAVE-01 composite key collapse, v1.10 SAVE-02 merge semantic inversion post-ship
- Milestone history: `MILESTONES.md` — v1.11 two-push idempotency problem, schema drift across Dev/QA/Prod
- Spec: `.planning/GSD_ENH-ST-002_PO_Optional.md` — ENH-ST-002 v1.1 full requirements
- User memory: `feedback_supabase_db_push.md` — db push is always deferred to user; migrations must be idempotent and not require interactive re-runs
- User memory: `project_supabase_envs.md` — three-environment setup with known schema drift risk

---
*Pitfalls research for: PO-Optional / Graceful Unmatched-Reference Import — Freight Logistics (v1.12 ENH-ST-002)*
*Researched: 2026-05-01*
