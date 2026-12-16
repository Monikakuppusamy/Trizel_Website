# Phase 42: Shipment Upload — PO Optional with Deferred Auto-Linking - Research

**Researched:** 2026-04-29
**Domain:** Postgres triggers, RLS policy, PgTAP test patterns
**Confidence:** HIGH

## Scope

This RESEARCH.md is a **narrow supplement** to `42-CONTEXT.md` (which contains the full codebase scout, file paths, line numbers, and 17 locked D-XX decisions) and `42-SPEC.md` (9 locked SHIP requirements + 20 acceptance criteria). The planner MUST read both first. Research below covers only:

1. The `77-po-upload-history.sql` collision and the corrected schema number.
2. PgTAP idioms for **trigger** and **RLS policy** tests, with cite-able excerpts.
3. Postgres trigger pitfalls specific to `kit.trg_purchase_orders_auto_link_shipments()` (recursion, SECURITY DEFINER + RLS, `UPDATE OF` semantics, bulk-insert fan-out).
4. Validation Architecture (5-dimension Nyquist test plan).

## Schema Number Resolution

**Collision:** D-04 in CONTEXT.md proposed `77-shipment-po-auto-link-trigger.sql`, but `77-po-upload-history.sql` already exists [VERIFIED: `ls apps/web/supabase/schemas/`].

**Recommendation:** Use **`78-shipment-po-auto-link-trigger.sql`**. Numbers `78` and above are free. This preserves load order: 70 (PO core) → 71/72 (PO permissions/RLS) → 73 (PO storage) → 74 (po_shipment_links) → 75 (PO permission seeding) → 76 (PO bulk-upload RPC) → 77 (PO upload history) → **78 (NEW: shipment-PO auto-link trigger)**. The trigger function depends on `purchase_orders` (70), `shipments` (63), `po_shipment_links` (74), and the helper functions in 71. All present before 78. [VERIFIED: directory listing]

**Action for planner:** Treat every reference to "schema 77" / "77-shipment-po-auto-link-trigger.sql" in CONTEXT.md D-04, D-17, and §"Files To Modify" as **schema 78 / 78-shipment-po-auto-link-trigger.sql**. The migration timestamp file in `apps/web/supabase/migrations/` is unaffected (timestamp-prefixed, no number collision possible).

## PgTAP Test Patterns

Test files live at `apps/web/supabase/tests/database/`. All tests start with `BEGIN;` + load `basejump-supabase_test_helpers` + `select plan(N);` and end with `select * from finish(); ROLLBACK;`. [VERIFIED: read 3 test files]

### Auth Impersonation Helper

Helper signature: `select makerkit.authenticate_as('<test_user_handle>');` — sets JWT claims so `auth.uid()` inside triggers/policies returns the test user's UUID. Service role can be entered with `set local role service_role;` and reset with `set local role postgres;`. User creation: `select tests.create_supabase_user('<handle>', '<email>');`. UUID lookup: `tests.get_supabase_uid('<handle>')`. [VERIFIED: `triggers-user-tracking-accounts.test.sql:10–28`, `owner-role-rls.test.sql:16–22`]

### Pattern 1: Trigger correctness (mirror for SHIP-05)

From `triggers-user-tracking-accounts.test.sql:14–34` [VERIFIED]:

```sql
-- Authenticate first to set JWT claims (so auth.uid() works in triggers)
select makerkit.authenticate_as('user_tracking_test1');

-- Switch to service_role for INSERT (RLS policy already validated separately)
-- JWT claims are preserved so auth.uid() still works in triggers
set local role service_role;

INSERT INTO public.accounts (name, is_personal_account, primary_owner_user_id)
VALUES ('User Tracking Test Account', false, tests.get_supabase_uid('user_tracking_test1'));

set local role postgres;  -- reset for assertions

SELECT ok(
    (SELECT created_by = tests.get_supabase_uid('user_tracking_test1')
     FROM public.accounts WHERE name = 'User Tracking Test Account'),
    'accounts: created_by should be set to current user on insert'
);
```

**Apply to SHIP-05:** Authenticate as a user with `purchase_orders.manage`, INSERT a `purchase_orders` row whose `po_number` matches a pre-seeded shipment, then assert `select count(*) from po_shipment_links where purchase_order_id = NEW.id and shipment_id = S.id` equals 1.

### Pattern 2: RLS policy ALLOW/DENY (mirror for SHIP-07)

From `owner-role-rls.test.sql:96–179` [VERIFIED]:

```sql
-- ALLOW path: authenticate as user with permission, expect lives_ok
select makerkit.authenticate_as('owner_user');
select lives_ok(
  $$ delete from public.purchase_orders where id = '...' $$,
  'PERM-02: Owner-role user can delete purchase order'
);

-- DENY path: authenticate as user without permission, expect lives_ok
-- (RLS silently blocks — 0 rows affected, no exception)
select makerkit.authenticate_as('member_user');
select lives_ok(
  $$ delete from public.purchase_orders where id = '...' $$,
  'PERM-04: member (no purchase_orders.manage) cannot delete purchase order'
);
-- Then verify: SELECT is(SELECT count(*) FROM public.purchase_orders WHERE id = '...'), 1, 'row still exists');
```

**Critical PgTAP idiom for RLS:** Postgres RLS WITH CHECK violations on INSERT throw an error (use `throws_ok`); RLS USING violations on UPDATE/DELETE silently filter to zero rows (use `lives_ok` + a follow-up `is(count, expected)` assertion). [VERIFIED: see comments at `owner-role-rls.test.sql:131–135` and `:174–178`]

For SHIP-07, the INSERT path is what's being tested:
- ALLOW (LSP user with `shipments.manage`): use `lives_ok($$ insert into po_shipment_links ... $$, '...')` then `is(count, 1)`.
- DENY (basic member with neither permission): use `throws_ok($$ insert ... $$, 'new row violates row-level security policy', '...')` because INSERT WITH CHECK failures DO raise.

### Assertion vocabulary

`ok(boolean, message)`, `is(actual, expected, message)`, `lives_ok($$ ... $$, message)`, `throws_ok($$ ... $$, error_substring, message)`, `select plan(N)`, `select * from finish()`. [VERIFIED across all 3 test files]

## Trigger Pitfalls

### 1. Recursion risk: NONE

**Verdict:** No recursion path exists. [VERIFIED via static analysis of D-07 trigger body + schema 74:50–63]

The new trigger fires on `purchase_orders` INSERT/UPDATE OF po_number and INSERTs into `po_shipment_links`. The only existing trigger on `po_shipment_links` is `kit.set_created_by()` (BEFORE INSERT, sets `NEW.created_by := auth.uid()` and returns). It does NOT write to `purchase_orders` or anywhere else. No cycle. The new trigger does NOT fire on `po_shipment_links` writes — it fires on `purchase_orders` writes. [VERIFIED: `74-po-shipment-links.sql:50–63`]

### 2. SECURITY DEFINER + RLS interaction

The trigger function (D-06) runs as the function owner (postgres / superuser), which **bypasses all RLS policies on `po_shipment_links`** during the INSERT. This is intentional and correct: the trigger fires on legitimate `purchase_orders` writes (already RLS-validated upstream by the policy on `purchase_orders`), and the linkage is a system-managed side effect, not a user-initiated INSERT. [CITED: CLAUDE.md "Security Definer Function — Safe Pattern"]

**Required guards (per CLAUDE.md "Safe Pattern"):**

1. `SET search_path = ''` on the function — prevents search-path injection. [CITED: CLAUDE.md project instructions]
2. **In-function account-id equality check.** The query body in D-07 already does this: `WHERE s.account_id = NEW.account_id`. This is the cross-tenant safety boundary (SHIP-06 / AC-13). It MUST stay inside the function body — RLS cannot help here because SECURITY DEFINER bypasses it. [CITED: CONTEXT.md D-07]
3. Schema-qualify all relation references inside the function body (`public.shipments`, `public.po_shipment_links`) since `search_path` is empty. [VERIFIED: matches D-07 query as written]

The new RLS policy update (D-16, additive `OR can_manage_shipments`) is **only relevant to the eager-resolve path** (SHIP-04, INSERT executed by the LSP user's session). The trigger path doesn't touch RLS.

### 3. `UPDATE OF po_number` fires on no-change UPDATE

**Postgres semantics:** `UPDATE OF column` triggers fire on every UPDATE statement where the column appears in the SET list, **regardless of whether the value actually changed**. Postgres does not compare old vs new values for the trigger fire decision — it only checks the SQL syntax. [CITED: PostgreSQL docs — `CREATE TRIGGER` `UPDATE OF column_name`: "The trigger will only fire if at least one of the listed columns is mentioned as a target of the UPDATE command." Per https://www.postgresql.org/docs/17/sql-createtrigger.html] [ASSUMED — Postgres docs URL not fetched in this session; based on long-standing documented behavior]

**Implication for AC-11 (no duplicates on idempotent UPDATE):** The trigger WILL fire when a caller does `UPDATE purchase_orders SET po_number = po_number WHERE id = ...`. Idempotency is therefore **not** provided by the `UPDATE OF` clause — it is provided by the **two redundant guards inside the trigger body** (per D-07):

1. `WHERE NOT EXISTS (SELECT 1 FROM po_shipment_links l WHERE l.purchase_order_id = NEW.id AND l.shipment_id = s.id)` — pre-filter.
2. `ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING` — backstop using the existing unique constraint on `po_shipment_links` (schema 74:22).

Both guards are required by D-07 and both are present. AC-11 is satisfied. [VERIFIED: D-07 query text + schema 74:22 unique constraint]

### 4. Bulk-insert fan-out (accepted trade-off)

The new trigger is row-level (`FOR EACH ROW`, per D-06). Schema 76's bulk PO upload RPC INSERTs POs row-by-row inside the RPC body, which means **the trigger fires once per inserted PO**. Each fire does one `SELECT ... FROM shipments WHERE account_id = ... AND UPPER(TRIM(po_number)) = UPPER(TRIM(NEW.po_number))` plus an INSERT into `po_shipment_links`.

**Performance:** At Lovisa-scale volumes (tens to hundreds of POs per upload, per CONTEXT.md "Risks / Watch-Outs"), this is acceptable. [CITED: CONTEXT.md §"Risks / Watch-Outs"] If volumes climb to thousands, statement-level batching is the documented follow-up (deferred per CONTEXT.md). [VERIFIED]

**Mitigation already present:** The `SELECT ... FROM shipments WHERE account_id = ... AND UPPER(TRIM(po_number)) = ...` benefits from `idx_shipments_po_number on (account_id, po_number)` (Schema 63). The `UPPER(TRIM(...))` wrapping prevents direct index use, but the leading `account_id =` predicate alone narrows the scan dramatically per account. No additional index recommended at current volumes. [ASSUMED — index usage not EXPLAIN-verified in this session; based on schema 63 declaration cited in SPEC]

## Validation Architecture (Nyquist)

**Test framework:** PgTAP via `basejump-supabase_test_helpers v0.0.6`. Database tests live at `apps/web/supabase/tests/database/*.test.sql`. Tests run inside `BEGIN; ... ROLLBACK;` so each is isolated.

| Property | Value |
|----------|-------|
| Framework | PgTAP + `basejump-supabase_test_helpers` v0.0.6 |
| Config | None — tests are run via `supabase test db` (CLI) or pgTAP runner |
| Quick run | `pnpm --filter web supabase test db --file <test_file>.test.sql` (verify exact form during plan) |
| Full suite | `pnpm --filter web supabase test db` |

**Five test dimensions** (mirror SHIP-01..09 + ACs):

| D# | Dimension | SHIP refs | ACs | Test type | Approx command |
|----|-----------|-----------|-----|-----------|----------------|
| D1 | Trigger fires on PO INSERT, creates link for matching pre-existing shipment | SHIP-05, SHIP-06 | AC-09, AC-13, AC-14 | PgTAP trigger test | `supabase test db --file po-auto-link-trigger.test.sql` |
| D2 | Trigger fires on PO UPDATE OF po_number, creates link; same UPDATE re-run is idempotent | SHIP-05 | AC-10, AC-11 | PgTAP trigger test | (same file as D1) |
| D3 | Cross-tenant isolation — both directions (eager + trigger) | SHIP-06 | AC-12, AC-13 | PgTAP trigger + integration | (same file as D1) + Vitest/Playwright for eager path |
| D4 | RLS additive OR-clause: LSP user (`shipments.manage` only) ALLOWED to INSERT junction; basic member DENIED | SHIP-07 | AC-15, AC-16 | PgTAP RLS test | `supabase test db --file po-shipment-links-rls.test.sql` |
| D5 | Backfill correctness + idempotency (RAISE NOTICE counts; re-run on `db push` is no-op) | SHIP-08, SHIP-09 | AC-17, AC-18, AC-19, AC-20 | Migration-time RAISE NOTICE + post-deploy SQL audit | Manual on Dev → QA → Prod via `supabase db push` |

**Wave 0 gaps (test files to create):**

- [ ] `apps/web/supabase/tests/database/po-auto-link-trigger.test.sql` — covers D1 + D2 + D3 (trigger side). Mirrors the pattern from `triggers-user-tracking-accounts.test.sql`.
- [ ] `apps/web/supabase/tests/database/po-shipment-links-rls.test.sql` — covers D4. Mirrors the pattern from `owner-role-rls.test.sql`.
- [ ] App-level integration test for SHIP-04 eager-resolve path (Vitest or Playwright at the `upload-actions.ts` server-action level) — covers AC-07, AC-08, AC-12 (cross-tenant on the eager path). Locate by mirroring existing tests under `apps/web/app/home/[account]/shipments/_lib/server/__tests__/` if present, or alongside the action file. (Planner to verify directory.)

**Sampling rate:**
- Per task commit: run the single new PgTAP file via `supabase test db --file ...`.
- Per wave merge: run full PgTAP suite + the integration tests for `upload-actions.ts`.
- Phase gate: full suite green before `/gsd-verify-work`.

## Open Questions for Planner

None. CONTEXT.md and SPEC.md cover all design ambiguities. The only open item is the schema-number correction (77 → 78), surfaced above.

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|-------|---------|---------------|
| A1 | Postgres `UPDATE OF column` fires regardless of whether the column value actually changes | Trigger Pitfalls §3 | LOW — D-07's `WHERE NOT EXISTS` + `ON CONFLICT DO NOTHING` guards make AC-11 robust either way. If the assumption is wrong, the trigger simply fires less often (still correct). |
| A2 | The `idx_shipments_po_number on (account_id, po_number)` index helps at current volumes despite `UPPER(TRIM(...))` wrapping | Trigger Pitfalls §4 | LOW — even worst case (full per-account scan) is acceptable at tens-to-hundreds POs per upload per CONTEXT.md. |
| A3 | PgTAP test file run command is `pnpm --filter web supabase test db --file <path>` | Validation §Test framework | LOW — if the exact pnpm-script form differs, the planner verifies via `pnpm --filter web run` or `package.json` lookup during plan-phase. The framework itself (PgTAP + `basejump-supabase_test_helpers`) is verified. |

## Sources

### Primary (HIGH)
- `apps/web/supabase/tests/database/triggers-user-tracking-accounts.test.sql` — auth helper + trigger test pattern
- `apps/web/supabase/tests/database/triggers-timestamps-simple.test.sql` — service_role + assertion pattern
- `apps/web/supabase/tests/database/owner-role-rls.test.sql` — RLS ALLOW/DENY pattern, `lives_ok`/`throws_ok` idioms, fixture-setup pattern
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — existing INSERT policy, `kit.set_created_by` trigger
- `apps/web/supabase/schemas/` directory listing — schema 77 collision verified
- `CLAUDE.md` (project root) — SECURITY DEFINER safe pattern, helper-function inventory, migration workflow

### Secondary (MEDIUM-HIGH)
- `42-CONTEXT.md` — 17 locked decisions, code context, risks
- `42-SPEC.md` — 9 SHIP requirements, 20 ACs

### Tertiary (LOW)
- PostgreSQL docs `CREATE TRIGGER` `UPDATE OF column` semantics — referenced from training data, not fetched in this session [ASSUMED A1]

## Metadata

**Confidence breakdown:**
- Schema number resolution: HIGH (directly verified by directory listing)
- PgTAP patterns: HIGH (3 test files read, idioms cross-verified)
- Trigger pitfalls: HIGH (recursion + SECURITY DEFINER analyzed against actual schema 74; A1 is LOW but mitigated by D-07 design)
- Validation architecture: HIGH (5 dimensions map cleanly to 20 ACs)

**Research date:** 2026-04-29
**Valid until:** 2026-05-29 (30 days; stable)

## RESEARCH COMPLETE
