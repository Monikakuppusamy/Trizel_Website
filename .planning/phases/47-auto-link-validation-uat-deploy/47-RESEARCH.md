# Phase 47: Auto-Link Validation + UAT + Deploy — Research

**Researched:** 2026-05-04
**Scope:** Resolve the 12 open questions flagged in `47-CONTEXT.md`. No re-litigation of locked decisions.

---

## 1. Phase 46 schema filename for `resolve_po_mapping` (D-04, D-15)

**File:** `apps/web/supabase/schemas/80-resolve-po-mapping.sql` [VERIFIED via Read]. Function definition at lines 12–88; `grant execute ... to authenticated` at line 90. The function body still sets `updated_by = auth.uid()` (line 77), which the planner should preserve when refactoring the body to delegate to `kit.apply_po_mapping` (D-09 keeps trigger-path `updated_by` untouched, but the user-path may continue to set it before delegating — D-04 explicitly leaves this to the implementer).

## 2. Next free schema number (D-03)

**The CONTEXT assumption is WRONG.** The Phase 46 file already occupies number 80 (`80-resolve-po-mapping.sql`). The highest-numbered schema file in `apps/web/supabase/schemas/` is **80** [VERIFIED via `ls`]. The next free number is **81**. Recommended new file: `apps/web/supabase/schemas/81-apply-po-mapping.sql`. Update CONTEXT line 163 / D-03 references accordingly when the planner writes the plan.

## 3. `kit` schema typegen visibility

**Confirmed:** `apps/web/supabase/config.toml` line 10 has `schemas = ["public", "storage", "graphql_public"]` [VERIFIED] — `kit` is **not** included. Implication holds as stated in CONTEXT line 182: `kit.apply_po_mapping` will not appear in `apps/web/lib/database.types.ts`. Only `public.resolve_po_mapping` surfaces in `Database['public']['Functions']`. This is desired — `kit.apply_po_mapping` is called only from SQL (the trigger and `resolve_po_mapping`), never from JS/TS. No client-side typegen fallout from D-04 refactor.

## 4. REQUIREMENTS.md POOPT-AUTOLINK-01 wording rewrite (D-01)

**Current text** at `.planning/REQUIREMENTS.md` line 66 [VERIFIED via Read]:

> POOPT-AUTOLINK-01: After a successful PO batch upload, an application-layer post-upload sweep matches Unmatched shipments by `kit.normalize_po_number(raw_po_reference) = kit.normalize_po_number(uploaded.po_number)` (Path A).

**Proposed replacement** (aligns to ROADMAP §47 SC#1 and D-01):

> POOPT-AUTOLINK-01: When a `purchase_orders` row is inserted (or its `po_number` is updated), the existing `AFTER INSERT OR UPDATE OF po_number` row-level trigger `kit.trg_purchase_orders_auto_link_shipments()` matches Unmatched shipments in the same account by `kit.normalize_po_number(raw_po_reference) = kit.normalize_po_number(NEW.po_number)` (Path A) — atomically, in-transaction, with no application-layer sweep.

The change preserves the requirement ID and the normalize-equality contract; it only swaps "application-layer post-upload sweep" for "trigger-based, in-transaction." No change needed to POOPT-AUTOLINK-02..05.

## 5. D-08 multi-PO-in-same-batch race — PgTAP coverage feasibility

**Confirmed correct as written in CONTEXT line 78.** Postgres `AFTER INSERT ... FOR EACH ROW` triggers fire **per row, in insertion order, before the next row's trigger** — this is documented Postgres behavior for non-deferred row-level triggers. For a multi-row INSERT with two POs (PO_a, PO_b) both normalize-equal to one Unmatched shipment's `raw_po_reference`:

- Row 1 (PO_a) trigger fires: `purchase_orders` contains only PO_a (PO_b not yet inserted), the `NOT EXISTS` ambiguity guard at D-07 lines 64–70 passes (no other PO matches), shipment auto-links, `po_link_status` flips to `'matched'`.
- Row 2 (PO_b) trigger fires: the Path A SELECT at D-07 line 60 filters `s.po_link_status = 'unmatched'` — the now-matched shipment is excluded, returns zero rows, the FOR loop body never runs. **No harm, no error, no duplicate junction row.**

**PgTAP shape** for D-12 #2.5 (new assertion, recommend inserting between #2 and #3):
```sql
select lives_ok($i$
    insert into public.purchase_orders (account_id, po_number, ...)
    values
      (test.account_id, 'LOV-RACE', ...),
      (test.account_id, 'lov race', ...)  -- normalize-equivalent
$i$, 'multi-PO-same-batch insert lives');

select is( (select count(*) from public.po_shipment_links where shipment_id = test.shipment_id), 1::bigint,
    'exactly one junction row even though two normalize-equivalent POs were inserted in same batch');

select is( (select po_link_status::text from public.shipments where id = test.shipment_id), 'matched',
    'shipment ended up matched (to whichever PO inserted first)');
```
Use `lives_ok` + post-state `is(...)` checks rather than asserting which PO won — the order is implementation-detail-dependent on multi-row INSERT order.

## 6. D-12 #3 ambiguity-guard PgTAP scenario rewrite

**`purchase_orders` HAS a unique constraint on `(account_id, po_number)`.** [VERIFIED at `apps/web/supabase/schemas/70-purchase-orders-core.sql` line 61: `constraint purchase_orders_account_po_unique unique(account_id, po_number)`. There is also a 3-tuple unique on line 57: `unique(account_id, po_number, revision)`.]

**Implication:** The original D-12 #3 scenario ("seed PO `'LOV-XTEST'`, insert second PO `'LOV-XTEST'`") is impossible — the second INSERT would fail with `duplicate key violates unique constraint "purchase_orders_account_po_unique"` before any trigger logic runs.

**Corrected scenario** (uses normalize-equivalents — `kit.normalize_po_number` upper-trims, so `'LOV-XTEST'` and `'lov xtest'` and `'LOV XTEST'` all normalize identically but are distinct stored strings, satisfying the unique constraint):
```sql
-- Seed: existing PO 'LOV-XTEST' already in place (matched to other shipments).
-- Seed: Unmatched shipment with raw_po_reference = 'LOV-XTEST'.
-- ACT: insert a SECOND PO with po_number = 'lov xtest' (distinct literal, same normalized form).
select lives_ok($i$
    insert into public.purchase_orders (account_id, po_number, ...)
    values (test.account_id, 'lov xtest', ...)
$i$, 'second PO normalize-equivalent to first inserts cleanly (distinct literal)');

-- ASSERT: ambiguity guard fired — shipment NOT auto-linked because BOTH POs normalize-match.
select is( (select po_link_status::text from public.shipments where id = test.shipment_id), 'unmatched',
    'ambiguity guard: shipment stays unmatched when raw_po_reference matches multiple POs (normalize-equivalent)');

select is( (select count(*) from public.po_shipment_links where shipment_id = test.shipment_id), 0::bigint,
    'no junction row created when ambiguity guard fires');
```

## 7. `/gsd-verify-work` multi-phase syntax (D-21)

**Single-phase only.** `~/.claude/skills/gsd-verify-work/SKILL.md` line 4: `argument-hint: "[phase number, e.g., '4']"` and line 29 `Phase: $ARGUMENTS (optional)` plus the workflow text "Provide a phase number to start testing (e.g., /gsd-verify-work 4)" [VERIFIED]. The skill takes a single phase number argument; there is no multi-phase syntax.

**Plan must loop:** the deploy plan should write `/gsd-verify-work 43`, `/gsd-verify-work 44`, `/gsd-verify-work 45`, `/gsd-verify-work 46`, `/gsd-verify-work 47` as five sequential checkbox steps. Each invocation creates/updates its own `{phase}-UAT.md` file.

## 8. Phase 46 vitest harness file path

**Path:** `apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts` [VERIFIED via `find`]. After the D-04 refactor of `public.resolve_po_mapping` (body delegates to `kit.apply_po_mapping`), this vitest must still pass unchanged — that's the JS-level regression signal D-12 #7's PgTAP assertion proves at SQL level. Plan should add a smoke-test step: `pnpm --filter web test mapping-actions` after the schema refactor lands.

## 9. Loop vs set-based UPDATE+INSERT in D-07

**Recommendation: keep the FOR loop as written in D-07.** Rationale: project context is small operator volumes (CONTEXT line 75 explicitly says so), and the per-row `kit.apply_po_mapping(...)` invocation is already an idempotent, account-scoped UPDATE+INSERT. Set-based collapse adds complexity (would need an `apply_po_mapping_set` variant accepting an array, plus duplication of the ambiguity guard inside a single SQL statement) for no measurable win at expected volumes.

**Lock this:** plan does NOT collapse to set-based. Revisit only if PgTAP `EXPLAIN ANALYZE` on a 100-shipment seed shows trigger latency >100ms — captured as deferred item already in CONTEXT line 209.

## 10. Phase 46 corrective db push status

**Not pushed to Dev yet** [VERIFIED via STATE.md line 5 (`stopped_at: Phase 46 gap closure complete (9/9 plans) — PgTAP green, pending verifier + human UAT`) and line 28 (`Pending: (a) user db push of corrective migration 20260503112824_fix_resolve_po_mapping_column_name.sql`)]. Migration files present in repo: `20260503110731_resolve_po_mapping_function.sql`, `20260503112824_fix_resolve_po_mapping_column_name.sql`, `20260503115220_fix_resolve_po_mapping_remove_updated_at.sql` [VERIFIED via `ls migrations/`].

**Hard precondition for Phase 47:** the deploy plan's first checkbox must be "Phase 46 corrective migration(s) pushed to Dev and verified working before any Phase 47 schema work begins." Phase 47 PgTAP D-12 #7 (Phase 46 user-path regression assertion) and the UAT scenario (d) (mapping view manual resolve) both depend on a working `resolve_po_mapping`. If the user has not yet pushed `20260503112824_*` and `20260503115220_*` to Dev, Claude must surface this as a blocker, not silently proceed.

## 11. PgTAP harness pattern

Header from `apps/web/supabase/tests/phase43-po-optional-schema.sql` lines 21–38 [VERIFIED]:

```sql
BEGIN;
create extension if not exists "basejump-supabase_test_helpers" version '0.0.6';

select plan(N);  -- N = total assertion count

-- Fixture: create user + team account so SECURITY DEFINER triggers see real auth.uid()
select tests.create_supabase_user('phase47_uploader', 'phase47_uploader@test.com');
set local role service_role;
select public.create_team_account('Phase47Test'::text, tests.get_supabase_uid('phase47_uploader'));
select set_config('test.account_id', makerkit.get_account_id_by_slug('phase47test')::text, true);
set local role postgres;

-- ... assertions ...

select * from finish();
ROLLBACK;
```

The companion harness `apps/web/supabase/tests/resolve-po-mapping.test.sql` (Phase 46) shows multi-account scenarios using `tests.create_supabase_user` + `public.create_team_account` per account, with `makerkit.authenticate_as` to switch caller context for permission gate assertions [VERIFIED via Read]. Phase 47 should follow the same pattern for D-12 #4 cross-account isolation.

## 12. Seed data shape for UAT (D-16)

**Recommendation: idempotent SQL fixtures file at `.planning/phases/47-auto-link-validation-uat-deploy/fixtures/47-uat-seed.sql`.** Rationale based on what already exists [VERIFIED]:

- `apps/web/supabase/seed.sql` is large (700+ lines) and dedicated to platform-wide test users + accounts; adding phase-specific UAT POs/shipments would pollute it.
- `apps/web/supabase/seeds/shipment-seed.sql` already exists and is auto-loaded via `config.toml` line 110 (`sql_paths = ['seed.sql', './seeds/*.sql']`) — but that file is for general shipment-tracking demo data, not phase-specific UAT.
- A one-shot fixtures file under `.planning/phases/47-.../fixtures/` keeps the seed scoped to this phase, doesn't auto-run on `supabase start`, and the user can paste it via `psql` or Supabase Studio when starting UAT.

**Shape:**
```sql
-- 47-uat-seed.sql — paste into Supabase Studio SQL editor before running UAT scenarios.
-- Idempotent: safe to re-run.
-- Account: ACME Logistics (b1000000-0000-0000-0000-000000000001) — already in seed.sql.
-- Adds: 2 POs ('LOV-EXIST', 'LOV-PRESEED') + 1 Unmatched shipment with raw_po_reference='LOV-XTEST2'
--       which scenario (e) auto-links by uploading PO 'LOV-XTEST2'.

insert into public.purchase_orders (account_id, po_number, ...) values
  ('b1000000-0000-0000-0000-000000000001', 'LOV-EXIST', ...),
  ('b1000000-0000-0000-0000-000000000001', 'LOV-PRESEED', ...)
on conflict (account_id, po_number) do nothing;

insert into public.shipments (account_id, raw_po_reference, po_link_status, ...) values
  ('b1000000-0000-0000-0000-000000000001', 'LOV-XTEST2', 'unmatched', ...);
-- (no on conflict — shipments has no natural unique key for this; user prunes manually before re-running)
```

The plan's UAT plan should reference this fixtures path explicitly and the migration plan should NOT touch `seed.sql` or `seeds/*.sql`.

---

## Implications for PLAN

The planner must encode the following concrete impacts (each maps to a numbered question above):

1. **Schema 80 already taken** — refactor plan refers to `apps/web/supabase/schemas/80-resolve-po-mapping.sql` (Phase 46) as the file modified by D-04; new `kit.apply_po_mapping` helper goes in **`apps/web/supabase/schemas/81-apply-po-mapping.sql`** (not 80 as CONTEXT line 163 assumes). Update plan filenames accordingly.
2. **REQUIREMENTS.md edit is a single-line replacement** — plan must include a checkbox step that performs the exact wording swap at `.planning/REQUIREMENTS.md` line 66 (text in §4 above). Same commit can also update `.planning/STATE.md` if needed.
3. **Phase 46 corrective db push is a hard precondition** — the deploy plan's FIRST checkbox is "user confirms migrations `20260503112824_*` and `20260503115220_*` are pushed to Dev and `resolve_po_mapping` works there." If not, Phase 47 work blocks. Plan should explicitly call this out at the top of `47-PLAN.md` or `47-DEPLOY-PLAN.md`.
4. **PgTAP file `phase47-path-a-auto-link.sql`** uses the Phase 43 + Phase 46 harness header (basejump test helpers v0.0.6, `plan(N)`, `tests.create_supabase_user`, `public.create_team_account`, `set local role` toggles). N is at least 8 assertions: D-12 #1–7 plus the new D-08 multi-batch race assertion from §5 above.
5. **D-12 #3 scenario must be rewritten to use normalize-equivalents** — `'LOV-XTEST'` vs `'lov xtest'` (or `'LOV XTEST'`), because `purchase_orders` has unique `(account_id, po_number)`. Bake this rewrite into the PgTAP plan; do NOT use the literal-duplicate version in CONTEXT line 94.
6. **D-08 race gets its own PgTAP assertion** (assertion 2.5 / scenario "multi-row PO INSERT in same statement") with `lives_ok` + post-state `is(...)` shape from §5 above. This proves the fail-safe-by-accident behavior.
7. **`/gsd-verify-work` invocations are five separate sequential checkbox steps** in the plan: 43, 44, 45, 46, 47. No multi-phase syntax exists.
8. **Vitest smoke-test step** after D-04 schema refactor: `pnpm --filter web test mapping-actions` — references `apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts`. Must stay green; if it fails, the refactor broke `resolve_po_mapping` semantics.
9. **D-07 stays as a FOR loop** — plan locks this; deferred-items entry already exists for set-based collapse if volume changes.
10. **`kit` schema not in typegen** is confirmed — no need for the plan to handle a regenerated-types step for `kit.apply_po_mapping`. Typegen step (`pnpm supabase:web:typegen`) only matters for the public-facing `resolve_po_mapping` signature — which doesn't change in D-04 (still `(uuid, uuid, uuid) returns void`). Plan can include a typegen step for safety, but it should be a no-op diff.
11. **UAT seed file location:** `.planning/phases/47-auto-link-validation-uat-deploy/fixtures/47-uat-seed.sql` (new file). Plan creates this fixture as a discrete plan-step before the UAT scenarios; do NOT modify `apps/web/supabase/seed.sql` or `seeds/shipment-seed.sql`.
12. **`updated_by` in user-path stays:** Phase 46's `resolve_po_mapping` body currently sets `updated_by = auth.uid()` at line 77 [VERIFIED]. The D-04 refactor must preserve this (set `updated_by` BEFORE delegating to `kit.apply_po_mapping`, OR pass it through; implementer's call). The trigger path correctly does NOT set `updated_by` per D-09. The PgTAP D-12 #7 assertion should verify `updated_by IS NOT NULL` after a `resolve_po_mapping` call to lock this behavior.

## RESEARCH COMPLETE