# Phase 42: Shipment Upload — PO Optional with Deferred Auto-Linking - Context

**Gathered:** 2026-04-29
**Status:** Ready for planning

<spec_lock>
## SPEC.md Locked Requirements

This phase has a SPEC.md with 9 locked requirements (SHIP-01..09) and 20 falsifiable acceptance criteria (AC-01..20). The planner MUST read `42-SPEC.md` before authoring plans. The decisions below cover only HOW to implement what is already locked there — they do NOT override or amend the SPEC.

</spec_lock>

<domain>
## Phase Boundary

Convert the bulk shipment milestone CSV upload (`apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`) from UPDATE-only to UPSERT semantics. Rows whose `PO Number` matches an existing shipment in the same account continue to update milestone fields (today's behavior preserved); rows whose `PO Number` matches no existing shipment **create** a new shipment and eagerly link to a matching `purchase_orders` row in the same account if one exists. A new database trigger on `purchase_orders` auto-creates `po_shipment_links` rows when a future PO with a matching `po_number` is inserted (or its `po_number` is corrected via UPDATE). RLS on `po_shipment_links` INSERT is extended with an additive `OR can_manage_shipments` clause so LSP users (who hold `shipments.manage` but not `purchase_orders.manage`) can complete the eager-link path. A one-shot backfill SQL block embedded in the migration links every pre-existing shipment-PO matchable pair. CSV template format is invariant. `po_shipment_links.purchase_order_id` and `shipment_id` remain NOT NULL — junction rows only exist when both sides exist.

</domain>

<decisions>
## Implementation Decisions

### Eager-Resolve Query Strategy

- **D-01:** The eager-resolve PO lookup is **batched at parse time**, not per-row. After the parse loop has identified all rows that need new shipments (no matching `shipments.po_number`), collect the set of needs-create PO numbers and run a single bulk query: `select id, account_id, po_number from purchase_orders where account_id = :accountId and UPPER(TRIM(po_number)) = ANY(:normalizedArray)`. Resolve matches in memory and stamp each parsed row with the matched `purchase_order_id` (or null). This adds exactly one query per upload, regardless of row count.
- **D-02:** The current parse pipeline runs Supabase queries per row (`upload-actions.ts:341`, documented in v1.0 Phase 3 SUMMARY: *"parseUploadTemplate queries Supabase per row (not batched) for simplicity — acceptable for template upload volumes"*). The new bulk PO-lookup query is **additive** — it does not refactor the existing per-row shipment lookup. Per-row → per-row stays; the new query is one additional batched call.
- **D-03:** Preview accuracy: because PO matches are resolved at parse time, the preview pane CAN show "will link to PO {po_number}" on new-shipment rows — the data is already known by the time the preview renders. UX text decision deferred to D-08.

### Trigger Placement & Naming

- **D-04:** New schema file `apps/web/supabase/schemas/77-shipment-po-auto-link-trigger.sql` houses both the trigger function and the trigger itself. Cross-table triggers (function on `kit`, fires on `purchase_orders`, writes to `po_shipment_links`) deserve their own file rather than burying them in either source table's schema. Schema 77 sits after schema 76 (`purchase-orders-bulk-upload-rpc.sql`), preserving load order.
- **D-05:** Trigger function name: `kit.trg_purchase_orders_auto_link_shipments()`. Convention: `kit.trg_<source_table>_<action>_<target>`. Matches the pattern of `kit.set_created_by` (existing in schema 74) — `kit.*` namespace for trigger helpers, descriptive verbs.
- **D-06:** Trigger placement: `AFTER INSERT OR UPDATE OF po_number ON public.purchase_orders FOR EACH ROW`. Row-level (per user confirmation that current volumes don't need statement-level optimization). Function uses `SECURITY DEFINER` so it can INSERT into `po_shipment_links` regardless of the triggering user's RLS context — but with mandatory account-id equality enforced inside the function body to prevent cross-tenant linking. Match the "safe SECURITY DEFINER" pattern from CLAUDE.md.
- **D-07:** Inside the trigger function, the matching query is: `INSERT INTO public.po_shipment_links (account_id, purchase_order_id, shipment_id) SELECT NEW.account_id, NEW.id, s.id FROM public.shipments s WHERE s.account_id = NEW.account_id AND UPPER(TRIM(s.po_number)) = UPPER(TRIM(NEW.po_number)) AND NOT EXISTS (SELECT 1 FROM public.po_shipment_links l WHERE l.purchase_order_id = NEW.id AND l.shipment_id = s.id) ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING;` — the `WHERE NOT EXISTS` is belt-and-suspenders alongside the existing `unique(purchase_order_id, shipment_id)` constraint. Idempotency is guaranteed by both.

### Preview UX for "Create" Rows

- **D-08:** New-shipment rows in the preview pane render with a **tinted row background** (distinct from update-rows) — exact color follows the existing project convention (likely a pale amber or blue from the design system; the planner should reference rate-card / PO upload preview styling for precedent). No "NEW SHIPMENT" badge. No two-section split. Single unified table with row-level visual differentiation.
- **D-09:** The summary count gains a third bucket. Today's `summary: { importCount, skipCount, errorCount }` becomes `summary: { updateCount, createCount, skipCount, errorCount }`. The existing `importCount` field is **renamed** to `updateCount` (semantically correct under the new model) and `createCount` is new. The TypeScript interface `ParseResult.summary` (`upload-actions.ts:76–80`) and any client-side rendering of the summary need updating in lockstep.
- **D-10:** Preview row label: today's `status: 'import' | 'skip' | 'error'` becomes `status: 'update' | 'create' | 'skip' | 'error'`. The existing `status: 'import'` value is **renamed** to `'update'` (matching the renamed summary bucket). New value `'create'` for new-shipment rows. Client-side rendering of these strings in `upload-template-page.tsx` (and any matching i18n keys) updates accordingly.
- **D-11:** Preview row content for `status: 'create'` rows: render every CSV-row field as an "addition" (no diff comparison — there is no "before"). The "linked to PO {po_number}" annotation appears inline if D-03 resolved a match, or "no matching PO yet" if not. Differentiate visually from update-row diffs (which use the existing oldValue → newValue display).

### Migration Ordering & Deployment

- **D-12:** Phase 42 ships **independently and ahead of Phase 32** (v1.9 Super Admin Delete User FK Migration). Justification: Phase 42 unblocks LSP onboarding (DSV submitting milestone reports for shipments not yet pre-loaded); Phase 32 is internal admin tooling. The two migrations touch disjoint tables (`po_shipment_links` / `purchase_orders` for Phase 42; `auth.users` FK references for Phase 32) and are commutative — order doesn't affect either's correctness. Phase 42 lands first; Phase 32 continues independently.
- **D-13:** Branch strategy: continue on the current `feat/v1.11-shipment-po-optional` branch (auto-created at SPEC commit). PR target is `develop`. No coordination required with the `fix/trz7-delete-user-fk` branch (Phase 32).

### Backfill Visibility

- **D-14:** The one-shot backfill (SHIP-08) is embedded in the same migration as the schema changes (RLS policy update + trigger creation). The migration uses two `RAISE NOTICE` statements to make pair counts visible in `supabase db push` output:
  1. **Before INSERT:** `RAISE NOTICE 'Backfill preflight: % shipment-PO pairs eligible to link', (SELECT COUNT(*) FROM ...)` — counts the pairs that would match.
  2. **After INSERT:** `RAISE NOTICE 'Backfill complete: % po_shipment_links rows inserted', (SELECT COUNT(*) FROM po_shipment_links WHERE created_at >= :migration_start)` — counts what was actually inserted (the diff catches any near-simultaneous race).
- **D-15:** No manual gate between schema change and backfill. Single migration. Single deploy step per environment. Idempotency handled by `ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING` on the INSERT.

### Schema 74 Patch Shape

- **D-16:** RLS policy update on `po_shipment_links_insert` is **drop + recreate** (not `ALTER POLICY ... USING (...)` — Postgres 17 supports this syntax but the project's existing schema files use drop+recreate as the convention; consistency wins). The migration block:
  ```sql
  drop policy if exists "po_shipment_links_insert" on public.po_shipment_links;
  create policy "po_shipment_links_insert" on public.po_shipment_links
    for insert to authenticated with check (
      public.can_manage_purchase_orders(account_id)
      or public.can_manage_shipments(account_id)
    );
  ```
- **D-17:** Schema source-of-truth file `apps/web/supabase/schemas/74-po-shipment-links.sql` is updated in lockstep so `supabase db diff` produces no diff post-deploy. The schema file's documentation comment is updated to reflect that the table is no longer "immutable" only in spirit — the `created_by` audit field stays, and the new trigger doesn't UPDATE existing rows (it only INSERTs new junction rows). The "immutable" comment can stand if planners interpret it as "individual rows are not updated post-creation," which remains true.

### Claude's Discretion

The planner has discretion on:
- Specific TypeScript shape of the new `parsedRow.purchaseOrderId` field added by the batched lookup at D-01.
- Variable names, field ordering, log message text in `upload-actions.ts`.
- Exact column ordering inside the new `po_shipment_links` insert (the schema's existing order is the natural choice).
- Whether to introduce a small helper function for the normalization rule `UPPER(TRIM(x))` (one place vs three: eager-resolve query, trigger query, backfill query) — recommended yes, named `normalize_po_number(text)` returning text, defined in schema 77 alongside the trigger.
- Tinted background color hex for new-shipment rows in the preview (follow existing design system; pale amber if rate-card upload precedent uses it, otherwise pale blue).
- Whether the i18n keys for the new `'create'` and `'update'` status strings get new entries or reuse existing ones.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Locked Requirements
- `.planning/phases/42-shipment-upload-po-optional-with-deferred-auto-linking/42-SPEC.md` — **9 locked requirements (SHIP-01..09), 20 acceptance criteria (AC-01..20). MUST read before planning. Supersedes the original explore-session note.**

### Spec & Requirements
- `.planning/ROADMAP.md` §"Phase 42" — milestone v1.11 entry, 9 success criteria (mirror of SHIP-01..09)
- `.planning/REQUIREMENTS.md` — to be appended with SHIP-01..09 traceability rows during planning (the spec writer didn't auto-append; planner does this in the migration plan)

### Files To Modify
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` — convert UPDATE-only to UPSERT; add batched PO lookup; rename summary fields per D-09; add `'create'` row status per D-10; eager-link insert into `po_shipment_links`
- `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` — render new `'create'` status rows with tinted background per D-08; render third summary bucket per D-09; rename UI label "import" → "update"
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts` — `createShipment` is reused; planner should verify it accepts the milestone date fields too, or add a new helper `createShipmentFromUploadRow` that wraps `createShipment` + applies date columns
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — RLS policy update per D-16 (drop + recreate INSERT policy with OR clause)
- `apps/web/supabase/schemas/77-shipment-po-auto-link-trigger.sql` — **NEW FILE** to create, houses `kit.trg_purchase_orders_auto_link_shipments()` function + trigger registration + `kit.normalize_po_number(text)` helper

### Files To Create (Migration)
- `apps/web/supabase/migrations/<timestamp>_<descriptive_name>.sql` — created via `pnpm --filter web supabase migration new` per CLAUDE.md migration workflow. Contains: drop+recreate RLS policy, create-or-replace trigger function, create trigger, RAISE NOTICE preflight backfill count, INSERT backfill, RAISE NOTICE post backfill count

### Pattern References (read for precedent, not copy verbatim)
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — existing INSERT policy + `kit.set_created_by` trigger pattern
- `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts` — `TEMPLATE_COLUMNS` source of truth (DO NOT MODIFY)
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts:95–127` — `createShipment` defaults: `status='created'`, `phase='origin'`, `is_at_risk=false`
- v1.7 (Phase 30) Owner Role Permissions — additive RLS OR-clause pattern. See `.planning/milestones/v1.7-ROADMAP.md`.
- v1.0 Phase 3 — original 3-state upload flow + per-row Supabase queries pattern. See `.planning/milestones/v1.0-phases/03-data-ingestion/03-01-SUMMARY.md`.

### Files Explicitly NOT Touched (scope guard)
- `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts:TEMPLATE_COLUMNS` — CSV format is invariant per SHIP-03 / boundary out-of-scope list
- `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql` — bulk PO upload RPC is unchanged (the new trigger fires per-row from inside the RPC's own INSERTs without RPC modification)
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts:163` — manual single-shipment `createShipmentAction` is unchanged (the upload path uses `createShipment` directly, not this enhanceAction wrapper)
- `apps/web/supabase/schemas/01-enums.sql:app_permissions` — no new permission enum values
- `po_shipment_links.purchase_order_id` and `shipment_id` remain NOT NULL

### Supabase Projects (post-deploy)
- Dev: `fdzlhlgcytfcmgyelgme`
- QA: `quphjipmrzdzfdjmktsb`
- Prod: `kobqncidlxkzzsukdpzp`

### Linear / Issue Refs
- TRZ-49 — M:N PO-Shipment confirmation (already verified)
- TRZ-72 — `po_shipment_links` trigger reset to `set_created_by` only (clean ground)
- (No primary Linear ticket for Phase 42 yet — recommend creating one as part of plan-phase if the team uses Linear for tracking)

### Historical Context (do NOT use as design source)
- `.planning/notes/po-shipment-deferred-linking-design.md` — **SUPERSEDED**. Marked with banner. Preserved for the audit trail of why the design pivoted. The 42-SPEC.md is the active design.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `enhanceAction` from `@kit/next/actions` — already wraps `parseUploadTemplate` and `confirmTemplateImport` in `upload-actions.ts`. New helpers stay inside these or are called from them.
- `createShipment` from `shipment-mutations.ts:95–127` — server-side helper that inserts a `shipments` row with sensible defaults. Reusable for the new "create branch" of the upsert flow.
- `recalculateShipmentRisk` from `shipment-mutations.ts:risk-engine` — already called from `createShipment`. New shipments created from CSV inherit the same risk recalc by reusing `createShipment`.
- `kit.set_created_by()` — existing trigger on `po_shipment_links` (schema 74:50–63). The new junction rows inserted by the auto-link trigger and by the eager-resolve insert both pass through this — `created_by` is set to `auth.uid()` in both cases (PO uploader for trigger, LSP uploader for eager-resolve). For the backfill INSERT, `created_by` will be NULL since the migration runs as `postgres` superuser — acceptable; documented in the migration comment.
- `public.has_permission`, `public.can_manage_shipments`, `public.can_manage_purchase_orders` — existing RLS helpers. The new OR-clause uses both.
- `public.purchase_orders.account_po_unique` constraint (schema 70:61) — the eager-resolve query relies on this for at-most-one-match guarantees.

### Patterns to Mirror
- **Per-row Supabase queries in upload parse loop** — preserved per D-02. The new batched PO lookup is added; existing per-row shipment lookup stays.
- **3-state upload UX** (empty → preview → confirmed) — unchanged. Preview gains row tinting and a third summary bucket; flow control unchanged.
- **Additive OR-clause RLS update** (v1.7 Owner Role Permissions precedent) — `(can_manage_purchase_orders OR can_manage_shipments)` exactly mirrors the v1.7 pattern of adding `has_permission(...)` OR clauses without removing existing checks.
- **Defensive migration pattern** (per existing project memory: Dev/QA/Prod schema drift) — `if not exists`, `or replace`, `on conflict do nothing` throughout. `drop policy if exists` before `create policy` for the RLS update.
- **Schema source-of-truth in lockstep with migrations** — every migration file is paired with the corresponding edit in `apps/web/supabase/schemas/*.sql` so future `supabase db diff` runs are no-ops.

### Existing Constraints to Respect
- `shipments.po_number` allows duplicates per account (Phase 26 D-04 dropped the unique constraint for split-container scenarios). The multi-match guard (SHIP-02 / AC-03) replaces today's masked `.maybeSingle()` failure with an explicit error.
- `shipments.order_placement_date` is NOT NULL. The fallback chain (SHIP-03 / AC-04..06: booking_date → etd → upload date) handles this without a CSV format change.
- `purchase_orders.po_number` IS unique per account. The eager-resolve and trigger queries can rely on at-most-one-match.
- `po_shipment_links.unique(purchase_order_id, shipment_id)` — junction-table-level deduplication. The trigger's `ON CONFLICT DO NOTHING` is belt-and-suspenders.

### Risks / Watch-Outs
- **Trigger fan-out under bulk PO upload (TRZ-13 multi-PO RPC, schema 76)**: The new trigger fires per-row inside the bulk RPC. At v1.10 volumes (Lovisa: tens to hundreds of POs per upload), this is acceptable per user confirmation. If volumes climb to thousands per RPC call, the planner should consider statement-level batching as a follow-up.
- **The "immutable" comment in schema 74:45–46** says only `created_by` exists, no `updated_*`. The trigger only INSERTs new rows (not UPDATE) — so individual rows remain immutable post-creation. The comment can stand. Document this explicitly in the schema 74 patch comment so a future reader doesn't assume the trigger writes to existing rows.
- **`created_by` for backfill rows is NULL** because the migration runs as `postgres` superuser, not as an `auth.uid()` session user. The `kit.set_created_by()` trigger sets `auth.uid()` which is NULL outside an authenticated session. Acceptable for a deploy-time backfill — document in the migration comment.

</code_context>

<deferred_ideas>
## Noted for Later (out of scope for Phase 42)

- **Bulk-aware statement-level trigger optimization** — if PO upload volumes exceed thousands per RPC call, revisit the row-level trigger. Currently fine.
- **Soft-delete for `po_shipment_links`** — junction rows hard-delete today via `on delete cascade`. If audit retention requirements emerge, separate phase.
- **`raw_po_reference` column on `po_shipment_links`** — tested in /gsd-explore, rejected after codebase scout. The "raw" reference IS `shipments.po_number`. Don't reintroduce.
- **Manual UI for resolving ambiguous-match rows (SHIP-02)** — those rows surface as errors in preview. If support volume grows, build a resolution queue in a separate phase.
- **Backfill of historical shipments missing a `po_number` entirely** — out of scope; the SHIP-08 backfill only links shipments-with-po_number to existing POs. If orphan shipments need attention, separate cleanup phase.
- **Multi-PO upload via the milestone CSV** — CSV stays one-PO-per-row. Multi-PO entry is the v1.10 PO upload's responsibility, not this CSV.
- **Linear ticket for Phase 42** — recommend creating one (e.g., TRZ-XX) during plan-phase if the team uses Linear for tracking.

</deferred_ideas>

---

*Phase: 42-shipment-upload-po-optional-with-deferred-auto-linking*
*Context gathered: 2026-04-29*
*Next step: `/gsd-plan-phase 42` — break the work into plans (likely 1-2: schema migration + trigger + backfill in one plan; upload action + preview UX in another, or combined depending on planner judgment).*
