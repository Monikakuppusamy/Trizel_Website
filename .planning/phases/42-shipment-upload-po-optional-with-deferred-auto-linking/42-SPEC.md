# Phase 42: Shipment Upload — PO Optional with Deferred Auto-Linking — Specification

**Created:** 2026-04-29
**Ambiguity score:** 0.13 (gate: ≤ 0.20)
**Requirements:** 9 locked

> **Note on framing:** The ROADMAP entry was authored before the codebase was scouted and assumed the fix lived in `po_shipment_links` (new `raw_po_reference` column, nullable `po_id`, partial unique index). The codebase scout disproved that mental model — `shipments.po_number` is already the de-facto raw PO reference, and the `po_shipment_links` table is already used correctly as optional metadata. This SPEC re-anchors on the actual flow at `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` and supersedes the original framing. The phase name is preserved for traceability; consider renaming the ROADMAP entry to "Shipment Milestone Upload — Upsert + PO Auto-Linking."

## Goal

Convert the shipment milestone CSV upload (`upload-actions.ts`) from UPDATE-only to UPSERT semantics: rows whose `PO Number` matches an existing shipment in the same account continue to update milestone fields (today's behavior); rows whose `PO Number` matches no existing shipment **create** a new shipment (instead of rejecting with `"PO not found in system"`). Newly created shipments are eagerly linked to a matching `purchase_orders` row in the same account if one exists, and a database trigger auto-creates the `po_shipment_links` junction row whenever a future PO with that number is inserted (or its `po_number` is corrected).

## Background

The flow at `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` is the **bulk shipment milestone upload** (v1.0 Phase 3 — see `.planning/milestones/v1.0-phases/03-data-ingestion/03-01-SUMMARY.md`). It is exposed to LSP users via the LSP dashboard's Template Upload card (`shipment-dashboard.tsx:126,173`) and is the same flow shipper-side users use to update milestones. Today:

- The CSV has 14 columns: `PO Number` (required) + 3 text fields + 10 milestone date fields. Source: `template-config.ts:25–40`.
- The downloaded template is **pre-filled with current shipments** (one row per existing shipment).
- Each row matches an existing shipment by `(account_id, po_number)` using `.maybeSingle()` (`upload-actions.ts:341–346`).
- If no shipment is found for the PO Number → row is rejected with `"PO not found in system"` (line 362–373). **This is the failure being fixed.**
- The flow never inserts into `po_shipment_links`.

Adjacent context:

- `shipments.po_number` is `varchar(50) NOT NULL`, free-text, account-scoped via `idx_shipments_po_number on (account_id, po_number)`. The legacy `unique(account_id, po_number)` was dropped in Phase 26 (D-04) for split-container scenarios — multiple shipments per `po_number` are now schema-allowed. (Schema 63 lines 51, 94–97, 176.)
- `purchase_orders.po_number` is `varchar(50) NOT NULL` and **unique per account** via `purchase_orders_account_po_unique`. (Schema 70 line 61.)
- `po_shipment_links` is documented as immutable: only `created_by`, no `updated_*`. Existing INSERT policy is `can_manage_purchase_orders(account_id)`. (Schema 74 lines 45–46, 81–84.)
- `createShipment` mutation defaults `status='created'`, `phase='origin'`, `is_at_risk=false`, requires `account_id`, `po_number`, `order_placement_date`. (`shipment-mutations.ts:95–127`.)
- D-09: free-text PO number entry on the manual create-shipment dialog does NOT create a `po_shipment_links` row; only autocomplete-selected POs do. (`shipment-actions.ts:191–202`.)
- TRZ-49 verified: `po_shipment_links` is M:N — one PO can link to many shipments and vice versa.
- TRZ-72 reset the prior `po_shipment_links` trigger to `set_created_by` only — clean ground for the new PO-side trigger.

## Requirements

1. **SHIP-01 (Upsert semantics)**: Shipment milestone CSV upload creates a new shipment when no existing shipment in the account matches the row's `PO Number`.
   - Current: `upload-actions.ts:362–373` rejects the row with `errorReason: 'PO not found in system'`.
   - Target: When `.maybeSingle()` returns no existing shipment for `(account_id, po_number)`, the parser branches to a "create" pathway that inserts a new `shipments` row with the CSV row's date/text fields, `status='created'`, `phase='origin'` (matching `createShipment` defaults).
   - Acceptance: Uploading a CSV row with `PO Number='NEWPO123'` in an account that has no shipment with that PO number causes a new shipment to be inserted with `po_number='NEWPO123'` and the row's milestone date columns populated; the parser preview reports this row as `status: 'create'` (or equivalent), not `status: 'error'`.

2. **SHIP-02 (Ambiguous-match guard)**: When the CSV `PO Number` matches more than one existing shipment in the account, the row is rejected with a clear, user-facing message — no update is applied.
   - Current: `.maybeSingle()` (line 346) errors out at the database level when multiple rows match. The error is caught generically as "Database error looking up PO" (line 348–360) — misleading.
   - Target: Replace `.maybeSingle()` with a count or `.select()` + length check; when the result has 2+ rows, push a row error with `errorReason: 'Ambiguous PO Number — N shipments match. Please contact support.'` where N is the actual match count.
   - Acceptance: Seed two shipments with `po_number='DUP-001'` in the same account, upload a CSV row with `PO Number='DUP-001'`, observe the preview reports the row as error with the literal substring "Ambiguous PO Number" and the substring "2 shipments match"; neither shipment is modified by the confirm step.

3. **SHIP-03 (`order_placement_date` fallback)**: New shipments created via upload derive `order_placement_date` from the CSV row, never error on this field, never require a CSV format change.
   - Current: `shipments.order_placement_date` is `NOT NULL`. The CSV template (`template-config.ts:25–40`) does not include this column. The current update-only flow never has to populate it. A naive upsert would fail the NOT NULL constraint.
   - Target: For new-shipment rows, compute `order_placement_date` as the first non-null of: parsed `booking_date` from the row → parsed `etd` from the row → upload date (`now()::date` evaluated server-side at the time of confirm). The CSV template format is unchanged.
   - Acceptance: (a) New shipment from a row with `Booking Date='2026-05-01'` and `ETD='2026-05-10'` has `order_placement_date='2026-05-01'`. (b) New shipment from a row with no `Booking Date` and `ETD='2026-05-10'` has `order_placement_date='2026-05-10'`. (c) New shipment from a row with no `Booking Date` and no `ETD` has `order_placement_date = (the date the confirm action ran)`.

4. **SHIP-04 (Eager PO linking on upload)**: When a new shipment is created via upload, the action eagerly creates a `po_shipment_links` row if a matching `purchase_orders` row exists in the same account.
   - Current: The upload flow never inserts into `po_shipment_links`. Only the manual create-shipment-dialog autocomplete path does (D-09).
   - Target: After inserting the new shipment, query `purchase_orders` with `WHERE account_id = shipment.account_id AND UPPER(TRIM(po_number)) = UPPER(TRIM(:csvPoNumber))`. If exactly one PO is found, insert a `po_shipment_links` row `(account_id, purchase_order_id, shipment_id)`. If zero POs are found, do not insert a junction row (the deferred trigger will handle it later). Multiple POs cannot match — `purchase_orders.po_number` is unique per account (Schema 70 line 61).
   - Acceptance: (a) Account A has PO with `po_number='LINKED-1'`. CSV row with `PO Number='LINKED-1'` is uploaded; result: new shipment exists, AND exactly one `po_shipment_links` row exists with `(account_id=A, purchase_order_id=PO.id, shipment_id=Shipment.id)`. (b) Account A has no PO with `po_number='UNLINKED-1'`. CSV row with `PO Number='UNLINKED-1'` is uploaded; result: new shipment exists, AND no `po_shipment_links` row references it.

5. **SHIP-05 (Deferred PO linking trigger)**: A database trigger on `purchase_orders` auto-creates `po_shipment_links` rows for shipments waiting on the PO.
   - Current: No such trigger exists. TRZ-72 reset the prior `po_shipment_links` trigger to `set_created_by` only.
   - Target: A new `AFTER INSERT OR UPDATE OF po_number ON public.purchase_orders FOR EACH ROW` trigger that, for the affected PO, inserts a `po_shipment_links` row for every shipment where `shipments.account_id = NEW.account_id` AND `UPPER(TRIM(shipments.po_number)) = UPPER(TRIM(NEW.po_number))` AND no `po_shipment_links` row already exists with `(purchase_order_id=NEW.id, shipment_id=that shipment.id)`. The trigger lives on `purchase_orders` (not on `po_shipment_links`).
   - Acceptance: (a) Pre-existing shipment `S1` with `po_number='DEFER-1'` in account A and no junction row to any PO. Insert PO `P1` with `po_number='DEFER-1'` in account A. After insert: exactly one `po_shipment_links` row `(account_id=A, purchase_order_id=P1.id, shipment_id=S1.id)` exists. (b) Pre-existing shipment `S2` with `po_number='CORRECTED'` in account A. Existing PO `P2` has `po_number='WRONG'` in account A. Update `P2.po_number` to `'CORRECTED'`. After update: a junction row `(account_id=A, P2.id, S2.id)` exists.

6. **SHIP-06 (Cross-tenant safety)**: No `po_shipment_links` row is ever created with `shipments.account_id != purchase_orders.account_id`. Both eager and deferred paths join on `account_id`.
   - Current: Existing INSERT policy on `po_shipment_links` enforces `account_id` matches via `can_manage_purchase_orders(account_id)`, but the eager-resolve and trigger queries to be added must explicitly join on `account_id` as well.
   - Target: Both the eager-resolve query (SHIP-04) and the trigger query (SHIP-05) include `account_id = NEW.account_id` (or equivalent equality check) in their `WHERE` clauses.
   - Acceptance: Account A has shipment `S` with `po_number='SHARED'`. Account B inserts a PO with `po_number='SHARED'`. After the PO insert: no `po_shipment_links` row exists relating `S` (account A) to the new PO (account B). Verified by querying `select count(*) from po_shipment_links where shipment_id=S.id` returns 0.

7. **SHIP-07 (RLS for `po_shipment_links` INSERT — additive OR clause)**: The INSERT policy on `po_shipment_links` is extended to allow callers with `shipments.manage` permission, in addition to the existing `purchase_orders.manage`.
   - Current: Schema 74 lines 81–84: `create policy "po_shipment_links_insert" ... with check (public.can_manage_purchase_orders(account_id))`. An LSP user with `shipments.manage` but not `purchase_orders.manage` cannot insert.
   - Target: Update the policy `WITH CHECK` clause to `(public.can_manage_purchase_orders(account_id) OR public.can_manage_shipments(account_id))`. This matches the v1.7 Owner Role Permissions additive OR-clause precedent.
   - Acceptance: (a) An LSP user with `shipments.manage` (but not `purchase_orders.manage`) successfully completes the eager-resolve INSERT in SHIP-04 (a `po_shipment_links` row appears). (b) A user with neither `shipments.manage` nor `purchase_orders.manage` (e.g., a basic member) attempting to INSERT directly into `po_shipment_links` is denied by RLS.

8. **SHIP-08 (One-shot deploy backfill)**: A one-time SQL backfill executed during the Phase 42 deploy creates `po_shipment_links` rows for every pre-existing shipment-PO pair that matches.
   - Current: There are existing shipments created via the manual free-text path (D-09) whose `po_number` matches an existing `purchase_orders` row but no junction row exists.
   - Target: A backfill SQL block (`INSERT INTO po_shipment_links (account_id, purchase_order_id, shipment_id) SELECT ... ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING`) runs during the Phase 42 migration and inserts a junction row for every `(shipment, purchase_order)` pair where `shipment.account_id = purchase_order.account_id` AND `UPPER(TRIM(shipment.po_number)) = UPPER(TRIM(purchase_order.po_number))` AND no junction row already exists. The backfill runs once per environment as part of the migration; it is not a runtime-recurring job.
   - Acceptance: Pre-deploy in any given environment: a count query of `po_shipment_links` returns N. A count query of `(shipment × purchase_order)` matched pairs not in `po_shipment_links` returns M (≥0). Post-deploy in that environment: the count query of `po_shipment_links` returns N+M. Re-running the backfill SQL is idempotent (count stays at N+M).

9. **SHIP-09 (Three-environment migration)**: The schema changes (RLS policy update, new trigger, backfill SQL) apply cleanly to Dev, QA, and Prod via `supabase db push`. The `apps/web/supabase/schemas/74-po-shipment-links.sql` source-of-truth file is updated to reflect the new policy + trigger so future `supabase db diff` runs stay in sync.
   - Current: Schema 74 declares the existing policy + the `set_created_by` trigger. Three environments (Dev `fdzlhlgcytfcmgyelgme`, QA `quphjipmrzdzfdjmktsb`, Prod `kobqncidlxkzzsukdpzp`) have known schema drift per existing project memory.
   - Target: A migration file in `apps/web/supabase/migrations/` ALTERs the policy (`drop policy ... ; create policy ...` or `alter policy ...` if supported by Postgres 17), creates the new trigger function + trigger on `purchase_orders`, runs the one-shot backfill, and is idempotent (uses `if not exists` / `or replace` / `on conflict do nothing` guards). Schema 74 is updated to match. Migration applies cleanly via `pnpm --filter web supabase db push` to all three environments without manual intervention.
   - Acceptance: After `supabase db push` against each of Dev, QA, Prod: (a) `\\d+ purchase_orders` shows the new trigger; (b) the policy on `po_shipment_links` matches the new OR-clause definition; (c) post-deploy backfill row counts match the expected delta from SHIP-08; (d) re-running `supabase db push` is a no-op.

## Boundaries

**In scope:**

- Convert `upload-actions.ts` parse + confirm flow from UPDATE-only to UPSERT (SHIP-01, SHIP-02, SHIP-03).
- Eager-resolve `po_shipment_links` insert in the upload action when a matching PO exists (SHIP-04).
- New `purchase_orders` trigger that inserts `po_shipment_links` rows on PO INSERT and on UPDATE OF `po_number` (SHIP-05).
- RLS policy update on `po_shipment_links` INSERT — add `can_manage_shipments` OR-clause (SHIP-07).
- One-shot backfill SQL embedded in the Phase 42 migration (SHIP-08).
- Migration applied to Dev → QA → Prod (SHIP-09).
- Schema 74 source-of-truth file updated.
- Account-scoped, normalized (`UPPER(TRIM(x))`) match rule consistently used across eager + deferred + backfill paths (SHIP-06).

**Out of scope:**

- **CSV template format changes** — `Order Placement Date` is NOT added as a CSV column. Fallback chain in SHIP-03 covers the requirement without a format change.
- **`raw_po_reference` column on `po_shipment_links`** — the original explore-session design assumed this; the codebase scout proved `shipments.po_number` already serves this role.
- **Making `po_shipment_links.purchase_order_id` nullable** — junction rows continue to only exist when a real PO link exists. No "unmatched" placeholder rows in the junction table.
- **Partial unique index on `po_shipment_links` for null-`po_id` rows** — moot since `purchase_order_id` stays NOT NULL.
- **`resolved_by` / `resolved_at` audit columns on `po_shipment_links`** — there is no "unmatched → resolved" state machine on the junction table; the row simply doesn't exist until both sides do. `created_by` (set by the existing `kit.set_created_by()` trigger) suffices.
- **Manual UI for resolving ambiguous-match rows (SHIP-02)** — those rows surface as errors in the existing preview pane and route to manual support; no new UI in this phase.
- **Backfill of historical shipments missing a PO number entirely** — out of scope; the backfill only links existing shipments-with-`po_number` to existing POs.
- **Multi-PO linking from this CSV** — the CSV is one PO per row, one row per shipment. Multi-PO linking remains a separate flow (e.g., manual PO-side UI).
- **UX surface for "Unmatched PO" pill / list filter** — this was in the original explore design but no longer applies under the re-anchored design (there is no "unmatched" link state — the row either exists fully or does not exist).
- **New permission enum values** — uses existing `shipments.manage` and `purchase_orders.manage`.
- **Changes to the `purchase_orders` bulk-upload RPC (Schema 76)** — the new trigger fires on row-level INSERT/UPDATE; the bulk RPC's individual statements will trigger it correctly without RPC changes. Performance verified at current volumes per user confirmation.

## Constraints

- **CSV template format is invariant.** Phase 42 must not add, remove, or reorder columns in `template-config.ts:TEMPLATE_COLUMNS`. LSP users must be able to keep using their existing template files.
- **Existing UPDATE behavior must be preserved** for the matched-1-shipment case. Shippers using the pre-filled template to edit their own shipments must continue to see the same parse → preview → confirm flow with the same diff semantics.
- **`po_shipment_links.purchase_order_id` and `shipment_id` remain `NOT NULL`.** Junction rows only exist when both sides exist.
- **All matching is account-scoped and normalized.** Three locations must use the same rule: eager-resolve query (SHIP-04), trigger query (SHIP-05), backfill SQL (SHIP-08). Rule: `UPPER(TRIM(a)) = UPPER(TRIM(b)) AND a.account_id = b.account_id`.
- **Trigger is row-level** (per user confirmation that current volumes don't require a statement-level optimization).
- **`purchase_orders.po_number` uniqueness per account** is invariant (Schema 70 line 61) — eager-resolve and trigger queries can rely on at most one matching PO per account.
- **`shipments.po_number` is NOT unique per account** (Phase 26 D-04 dropped the constraint). Multi-match handling is required (SHIP-02).
- **Migration must be idempotent** — `if not exists`, `or replace`, `on conflict do nothing` throughout, given the three-environment drift situation.

## Acceptance Criteria

- [ ] **AC-01 (SHIP-01 happy path)**: Uploading a CSV row with `PO Number='NEWPO-001'` in an account containing zero shipments with that PO number causes a new shipment to be inserted with `po_number='NEWPO-001'`; the preview reports `status: 'create'`; the row is NOT reported as `status: 'error'` with `'PO not found in system'`.
- [ ] **AC-02 (SHIP-01 update path preserved)**: Uploading a CSV row with `PO Number='EXISTING-001'` matching exactly 1 existing shipment updates that shipment's milestone fields per the row, with no new shipment created; preview reports `status: 'import'` (existing label).
- [ ] **AC-03 (SHIP-02 ambiguous match)**: With two shipments seeded with `po_number='DUP-001'` in the same account, uploading a CSV row with `PO Number='DUP-001'` reports the row with `status: 'error'` and `errorReason` containing the literal substring `'Ambiguous PO Number'`; both seeded shipments are unchanged after confirm.
- [ ] **AC-04 (SHIP-03 fallback A)**: New shipment from row with `Booking Date='2026-05-01'`, `ETD='2026-05-10'` → `order_placement_date='2026-05-01'`.
- [ ] **AC-05 (SHIP-03 fallback B)**: New shipment from row with no `Booking Date`, `ETD='2026-05-10'` → `order_placement_date='2026-05-10'`.
- [ ] **AC-06 (SHIP-03 fallback C)**: New shipment from row with no `Booking Date` and no `ETD` → `order_placement_date = the date the confirm action ran` (server-side `now()::date`).
- [ ] **AC-07 (SHIP-04 eager link present)**: With PO `po_number='LINKED-1'` in account A and no existing shipment with that PO number, uploading a CSV row with `PO Number='LINKED-1'` results in: exactly one new shipment AND exactly one new `po_shipment_links` row `(account_id=A, purchase_order_id=PO.id, shipment_id=NewShipment.id)`.
- [ ] **AC-08 (SHIP-04 eager link absent)**: With no PO matching `po_number='ORPHAN-1'` in account A, uploading a CSV row with `PO Number='ORPHAN-1'` results in: exactly one new shipment AND zero new `po_shipment_links` rows referencing it.
- [ ] **AC-09 (SHIP-05 trigger on PO INSERT)**: With shipment `S` (`po_number='DEFER-1'`, account A) and no junction row, inserting a PO with `po_number='DEFER-1'` in account A causes exactly one `po_shipment_links` row `(account_id=A, purchase_order_id=NewPO.id, shipment_id=S.id)` to be created.
- [ ] **AC-10 (SHIP-05 trigger on PO UPDATE)**: With shipment `S` (`po_number='CORRECTED-1'`, account A) and existing PO `P` (`po_number='WRONG-1'`, account A) and no junction row between `S` and `P`, updating `P.po_number` to `'CORRECTED-1'` causes exactly one new `po_shipment_links` row `(account_id=A, purchase_order_id=P.id, shipment_id=S.id)` to be created.
- [ ] **AC-11 (SHIP-05 trigger no duplicates)**: When a junction row `(P.id, S.id)` already exists and `P` is updated (e.g., a non-`po_number` field changes, OR `po_number` is set to its current value), no new junction row is created — the trigger's existence check prevents duplicates. Idempotent.
- [ ] **AC-12 (SHIP-06 cross-tenant block — eager)**: With shipment `S` (`po_number='X'`, account A) and PO `P` (`po_number='X'`, account B), uploading a CSV in account A with `PO Number='X'` updates `S` (account A) but does NOT create a junction row to `P` (account B). Verified by `select count(*) from po_shipment_links where purchase_order_id=P.id`.
- [ ] **AC-13 (SHIP-06 cross-tenant block — trigger)**: With shipment `S` (`po_number='X'`, account A), inserting a PO `P` with `po_number='X'` in account B causes ZERO new `po_shipment_links` rows referencing `S`.
- [ ] **AC-14 (SHIP-04/05 normalization)**: With shipment `S` (`po_number=' po-1234 '`, account A) and PO `P` (`po_number='PO-1234'`, account A), the eager and trigger paths both correctly identify the match — junction row `(P.id, S.id)` is created.
- [ ] **AC-15 (SHIP-07 LSP can link)**: A user with role granting `shipments.manage` but NOT `purchase_orders.manage` running the upload successfully creates the eager `po_shipment_links` row in AC-07.
- [ ] **AC-16 (SHIP-07 unauthorized denied)**: A user with neither `shipments.manage` nor `purchase_orders.manage` attempting a direct INSERT into `po_shipment_links` is rejected by RLS.
- [ ] **AC-17 (SHIP-08 backfill correctness)**: Pre-deploy snapshot count of `po_shipment_links` is N. Snapshot count of unmatched-but-matchable pairs (existing shipment + existing PO with same normalized `po_number` in same account, no junction row) is M. Post-deploy count of `po_shipment_links` is exactly N+M.
- [ ] **AC-18 (SHIP-08 backfill idempotency)**: Re-running the backfill SQL block manually after the migration is a no-op — count remains N+M, no duplicates inserted.
- [ ] **AC-19 (SHIP-09 three-env migration)**: `pnpm --filter web supabase db push` against Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Prod (`kobqncidlxkzzsukdpzp`) each apply cleanly with no manual intervention. Re-running on each is a no-op.
- [ ] **AC-20 (SHIP-09 schema sync)**: After deploy, `pnpm --filter web run supabase:db:diff` produces no diff — schemas/74-po-shipment-links.sql matches the deployed state.

## Ambiguity Report

| Dimension          | Score | Min  | Status | Notes                                                                                                  |
|--------------------|-------|------|--------|--------------------------------------------------------------------------------------------------------|
| Goal Clarity       | 0.90  | 0.75 | ✓      | Re-anchored on actual flow at upload-actions.ts; UPDATE→UPSERT pivot is concrete.                      |
| Boundary Clarity   | 0.85  | 0.70 | ✓      | All 4 boundary decisions locked (fallback chain, multi-match guard, backfill, permission OR-clause).   |
| Constraint Clarity | 0.80  | 0.65 | ✓      | Tenant scope + normalization + permission + idempotency rules explicit.                                |
| Acceptance Criteria| 0.85  | 0.70 | ✓      | 20 falsifiable pass/fail criteria.                                                                     |
| **Ambiguity**      | 0.13  | ≤0.20| ✓      |                                                                                                        |

## Interview Log

| Round | Perspective    | Question summary                                                                              | Decision locked                                                                                                                                                                                       |
|-------|----------------|-----------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| —     | Pre-interview  | Initial design from /gsd-explore session                                                      | `raw_po_reference` on `po_shipment_links`, nullable `po_id`, partial unique index, M:M trigger.                                                                                                       |
| 1     | Researcher     | Q1 audit columns / Q2 RLS for eager-resolve                                                   | A1: add `resolved_by`/`resolved_at`. A2: investigate permissions and recommend.                                                                                                                       |
| 1.5   | Researcher     | Codebase scout — discovered `upload-actions.ts` is UPDATE-only flow keyed on `shipments.po_number`, never inserts into `po_shipment_links`. Original design targets wrong mechanism. | Original design abandoned.                                                                                                                                                                            |
| 2a    | Researcher     | Confirm "LSP shipment intake" flow exists?                                                    | Exhaustive monorepo search confirmed: same flow, different entry point. v1.0 Phase 3's "Bulk shipment milestone upload via CSV template" exposed to LSP via dashboard's Template Upload card.        |
| 2b    | Boundary Keeper| 4 new boundary questions: order_placement_date fallback / multi-match / permission / backfill | A1: booking_date → etd → upload date. A2: error "Ambiguous PO Number — N shipments match." A3: extend RLS with OR-clause for `can_manage_shipments` (additive, matches v1.7 precedent). A4: one-shot backfill SQL during deploy. |

---

*Phase: 42-shipment-upload-po-optional-with-deferred-auto-linking*
*Spec created: 2026-04-29*
*Source exploration: `.planning/notes/po-shipment-deferred-linking-design.md` (note: the original design was superseded by the codebase scout in this SPEC; the note remains as historical context only)*
*Next step: /gsd-discuss-phase 42 — implementation decisions (where the eager-resolve query lives in the parse pipeline; trigger function naming and placement; migration ordering relative to v1.9 Phase 32; specific schema 74 patch shape).*
