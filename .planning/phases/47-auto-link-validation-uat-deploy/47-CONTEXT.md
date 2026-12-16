# Phase 47: Auto-Link Validation + UAT + Deploy — Context

**Gathered:** 2026-05-04
**Status:** Ready for planning
**Depends on:** Phases 43–46 complete (Phase 46 currently awaiting corrective db push + verifier + human UAT — must finalize before Phase 47 UAT runs).

<domain>
## Phase Boundary

Extend the existing Phase 42 trigger `kit.trg_purchase_orders_auto_link_shipments()` with Path A semantics so that when a PO is inserted (or its `po_number` updated), Unmatched shipments in the same account whose `raw_po_reference` normalizes to the new PO's `po_number` are automatically resolved — `po_number` set, `po_link_status` flipped to `'matched'`, `raw_po_reference` cleared, and a `po_shipment_links` junction row inserted — atomically and without any application-layer call. Then run all 5 local UAT scenarios end-to-end, push the migration cleanly to Dev → QA → Prod, document Path B as deferred to v1.13, run `/gsd-verify-work` against the v1.12 phase set, and close the milestone via `/gsd-complete-milestone v1.12`.

In scope:
- Trigger extension in `kit.trg_purchase_orders_auto_link_shipments()` (existing function, schema 78) plus a new `kit.apply_po_mapping(...)` SECURITY DEFINER helper that holds the data-mutation logic.
- Refactor `public.resolve_po_mapping(...)` (Phase 46) to call the new helper after its permission check — single source of truth for the UPDATE+INSERT work.
- New schema source-of-truth file housing `kit.apply_po_mapping(...)`.
- Hand-written migration mirroring schema files (idempotent, RAISE NOTICEs, defensive against three-env drift).
- PgTAP regression suite covering all 5 ROADMAP success criteria for the trigger extension (zero/one/many shipments per PO; ambiguous-PO guard; cross-account isolation; idempotency).
- 5 local UAT scenarios run manually in the browser; pass evidence captured in `47-UAT.md`.
- Dev → QA → Prod migration push (each user-run); QA Nagi UAT; Prod schema-lockstep verification.
- Path B deferral note recorded in REQUIREMENTS.md status table (already done) plus a one-line v1.13 backlog note.
- `/gsd-verify-work` passes for the v1.12 phase set (43–47).
- `/gsd-complete-milestone v1.12`.

Out of scope:
- Path B (`no_po` rows auto-linked via Container Number / HBL Number) — deferred to v1.13 since `purchase_orders` does not carry container/HBL fields. `no_po` rows resolvable via the Phase 46 mapping view in v1.12.
- Application-layer post-upload sweep (rejected — see decision D-01).
- Playwright e2e (consistent with Phases 45 & 46 — manual UAT only).
- Any new UI work (Phase 46 mapping view + Phase 45 pills are the entire user surface).
- Schema changes to `purchase_orders` or `shipments` beyond what Phase 43 already shipped.

</domain>

<decisions>
## Implementation Decisions

### Path A mechanism

- **D-01 (Trigger, not application-layer sweep):** Path A auto-link is implemented by extending the existing Phase 42 trigger `kit.trg_purchase_orders_auto_link_shipments()`. ROADMAP §47 SC#1 wins over REQUIREMENTS POOPT-AUTOLINK-01's "post-upload sweep" wording — the trigger is already SECURITY DEFINER, row-level, account-scoped, and proven; an app-layer sweep would be a second async pass that's harder to test, adds latency, and creates a window where Unmatched rows briefly exist after a matching PO is inserted. **Researcher: update REQUIREMENTS.md POOPT-AUTOLINK-01 wording to match ROADMAP (trigger-based) so the two source docs stop contradicting.**
- **D-02 (Extension fires on the same INSERT/UPDATE OF po_number trigger):** No new trigger, no new trigger registration. Existing `trg_purchase_orders_auto_link_shipments` continues to fire `AFTER INSERT OR UPDATE OF po_number ON public.purchase_orders FOR EACH ROW`. The function body gains a second matching pass against `shipments WHERE po_link_status = 'unmatched' AND normalize(raw_po_reference) = normalize(NEW.po_number)`.

### Reuse shape (one source of truth for the data work)

- **D-03 (Extract shared helper `kit.apply_po_mapping`):** Create `kit.apply_po_mapping(p_account_id uuid, p_shipment_id uuid, p_purchase_order_id uuid) RETURNS void`, `LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''`. Body does the data work only — no permission check:
  1. Look up `po_number` from `purchase_orders.id` (validated against `p_account_id`); RAISE EXCEPTION on mismatch.
  2. `UPDATE public.shipments SET po_number = v_po_number, po_link_status = 'matched', raw_po_reference = NULL, updated_at = now() WHERE id = p_shipment_id AND account_id = p_account_id;` (do NOT set `updated_by` from the trigger context — see D-09).
  3. `INSERT INTO public.po_shipment_links (account_id, purchase_order_id, shipment_id) VALUES (...) ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING;`
  4. `GRANT EXECUTE ON FUNCTION kit.apply_po_mapping(uuid, uuid, uuid) TO authenticated, service_role;` (authenticated needed because the trigger itself is invoked by authenticated callers; SECURITY DEFINER means the helper executes with the function-owner's privileges regardless).
- **D-04 (Refactor `public.resolve_po_mapping` to delegate):** `resolve_po_mapping` keeps its `has_permission(..., 'shipments.manage')` gate, then calls `kit.apply_po_mapping(p_account_id, p_shipment_id, p_purchase_order_id)` instead of inlining the UPDATE+INSERT. The function from Phase 46 (D-15) shrinks to: permission check → shipment status precondition (must be `unmatched` or `no_po`) → `kit.apply_po_mapping(...)`. Researcher: confirm the precondition stays in `resolve_po_mapping` and is NOT moved into the helper — the trigger path doesn't have the precondition (it operates on shipments selected by an SQL filter that already enforces `po_link_status = 'unmatched'`).
- **D-05 (Trigger calls helper without permission check):** The trigger function selects qualifying Unmatched shipments and calls `kit.apply_po_mapping(NEW.account_id, s.id, NEW.id)` for each. No `has_permission` check inside the trigger path because the upstream caller already passed `purchase_orders.manage` to insert the PO row, and the helper's account-id equality guards (D-03 step 1, plus the SELECT's `WHERE s.account_id = NEW.account_id`) prevent cross-tenant work.

### Trigger body — exact extension

- **D-06 (Existing INSERT preserved):** The current `INSERT INTO public.po_shipment_links ... SELECT ... WHERE normalize(s.po_number) = normalize(NEW.po_number)` block stays untouched. It handles the eager-link path (PO arrives after a shipment with matching `po_number` was inserted via Phase 42 upsert).
- **D-07 (New Path A block runs after the existing INSERT):** Add a second block:
  ```sql
  -- Phase 47 Path A — auto-link Unmatched shipments by raw_po_reference.
  for v_shipment in
    select s.id
      from public.shipments s
     where s.account_id = NEW.account_id
       and s.po_link_status = 'unmatched'
       and kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)
       -- ambiguity guard: skip if this shipment's raw_po_reference also matches another PO in the same account.
       and not exists (
         select 1
           from public.purchase_orders po
          where po.account_id = NEW.account_id
            and po.id <> NEW.id
            and kit.normalize_po_number(po.po_number) = kit.normalize_po_number(s.raw_po_reference)
       )
  loop
    perform kit.apply_po_mapping(NEW.account_id, v_shipment.id, NEW.id);
  end loop;
  ```
  Loop is fine — operator volumes are small; per-row trigger semantics already in place. Researcher: if a set-based path is preferred, refactor `kit.apply_po_mapping` to also accept arrays / collapse to a single UPDATE + INSERT inside `kit.apply_po_mapping_set(...)`; only do this if PgTAP / explain-analyze shows the loop is a problem.
- **D-08 (Ambiguity guard semantics — single-PO match required):** The `NOT EXISTS` clause in D-07 enforces "skip if `s.raw_po_reference` matches more than one PO in the same account." If only NEW matches, the shipment auto-links. If NEW + any other PO match, NEW does NOT auto-link this shipment — the row stays Unmatched for manual resolution via the Phase 46 mapping view. This is the literal reading of ROADMAP §47 SC#2's "guard protects against a single `raw_po_reference` matching multiple POs, not the reverse."
  - **Multiple shipments → one PO is fine** and auto-links them all (the FOR loop in D-07 naturally handles this — the SELECT returns N rows, each goes through `kit.apply_po_mapping`).
  - **Multiple POs in the same upload batch:** statement-level batch visibility is per-row trigger dependent. If two POs in the same INSERT each match the same shipment's `raw_po_reference`, the first row's trigger sees only itself (the second row hasn't been inserted yet) and would auto-link; then the second row's trigger fires, the shipment is already `'matched'`, the SELECT returns zero rows, no harm done. **Researcher: write a PgTAP assertion specifically for this race** — it's the subtle case where the literal ambiguity guard fails-safe by accident. If that's deemed insufficient, the alternative is a CONSTRAINT TRIGGER deferred to end of statement or a unique constraint on `(account_id, normalize(po_number))` on `purchase_orders` — both larger changes; flag in research, don't bake in here.

### Concurrency, locking, audit

- **D-09 (No `updated_by` set from trigger):** `kit.apply_po_mapping` does NOT set `shipments.updated_by`. Reasoning: `auth.uid()` inside SECURITY DEFINER context is the session user (the PO uploader), but conceptually the auto-link is a system action, not a user action against the shipment. Leave `updated_by` untouched on auto-link; Phase 46's `resolve_po_mapping` user-facing path can still set it inside its own body before delegating (researcher's call — capture in PLAN). Audit log entry, if any, is out of scope (carried over from Phase 46 deferred items).
- **D-10 (Locking — rely on existing FK + unique constraints):** No explicit `SELECT ... FOR UPDATE` inside `kit.apply_po_mapping`. Rationale: the `po_shipment_links` UNIQUE constraint + `ON CONFLICT DO NOTHING` covers the junction-row race; the shipment UPDATE is naturally serialized by Postgres row-level locks. Concurrent triggers operating on the same shipment from two different POs are blocked by D-08's ambiguity guard from running at all (only one PO can match unambiguously). Researcher: if Phase 46 + Phase 47 both touching `resolve_po_mapping`/`apply_po_mapping` at once is a concern, document it as a known-acceptable race (idempotent end state).

### Trigger NULL guard (Phase 43 D-07)

- **D-11 (Phase 43 NULL guard preserved verbatim):** The first statement of `kit.trg_purchase_orders_auto_link_shipments()` remains `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;`. Path A logic (D-07) sits below the existing INSERT block, so it inherits the NULL guard automatically.

### PgTAP regression suite

- **D-12 (Coverage targets — match ROADMAP success criteria 1 + 2):** New PgTAP file `apps/web/supabase/tests/phase47-path-a-auto-link.sql`. Assertions:
  1. **Happy path:** seed an Unmatched shipment with `raw_po_reference = 'LOV-XTEST'`; insert a PO with `po_number = 'LOV-XTEST'`; assert shipment row is now `po_link_status = 'matched'`, `po_number = 'LOV-XTEST'`, `raw_po_reference IS NULL`; assert exactly one `po_shipment_links` row exists for the pair.
  2. **Multiple shipments → one PO:** seed two Unmatched shipments both with `raw_po_reference = 'LOV-XTEST'`; insert one PO `'LOV-XTEST'`; assert BOTH shipments auto-link and two `po_shipment_links` rows exist.
  3. **Ambiguity guard:** seed an existing PO `'LOV-XTEST'` (matched to other shipments); seed an Unmatched shipment with `raw_po_reference = 'LOV-XTEST'`; insert a SECOND PO with `po_number = 'LOV-XTEST'` (researcher: confirm whether `purchase_orders` has a unique constraint on `(account_id, po_number)` — if it does, this scenario rewrites: ambiguity arises only via different normalize-equivalents, e.g., `'lov-xtest'` vs `'LOV XTEST'`); assert the shipment is NOT auto-linked.
  4. **Cross-account isolation:** seed an Unmatched shipment in account A with `raw_po_reference = 'LOV-XTEST'`; insert a PO `'LOV-XTEST'` in account B; assert account A's shipment is NOT touched.
  5. **Idempotency on `UPDATE OF po_number` to same value:** insert a PO `'LOV-XTEST'`, observe one auto-link; UPDATE same PO setting `po_number = 'LOV-XTEST'` (no-op); assert no duplicate junction row, no extra UPDATE on the shipment.
  6. **NULL guard regression:** insert a PO with `po_number = NULL`; assert no triggers fire, no junction rows, no shipment changes.
  7. **Phase 46 user-path still works:** call `public.resolve_po_mapping(...)` as a user with `shipments.manage` on a `no_po` shipment; assert the same end state. This is the regression assertion that proves the D-04 refactor didn't break Phase 46.
- **D-13 (No new vitest):** Phase is server/SQL-only. The Phase 46 vitest for `resolve_po_mapping` is the entry point for the user-facing path; the trigger path has no JS/TS surface to test.

### 5 local UAT scenarios

- **D-14 (Manual browser walkthrough — no Playwright):** All 5 scenarios run by user in the local dev environment. Pass evidence captured in `.planning/phases/47-auto-link-validation-uat-deploy/47-UAT.md` as a checkbox table with observed-behavior notes per scenario. No screenshots required (consistent with Phase 45/46 UAT discipline).
- **D-15 (UAT scenarios — exact preconditions):** Each scenario in `47-UAT.md` includes:
  - **(a) Happy path** — Upload a shipment milestone CSV row with `PO Number = LOV-EXIST` (existing PO). Expected: shipment row appears in list with no pill, `po_link_status='matched'`, `raw_po_reference` empty.
  - **(b) Unmatched PO** — Upload a row with `PO Number = LOV-XTEST` (no matching PO). Expected: amber pill on list and detail page, `raw_po_reference = 'LOV-XTEST'` shown inline.
  - **(c) Blank PO** — Upload a row with `PO Number = ''`. Expected: grey pill on list and detail; `raw_po_reference` empty.
  - **(d) Mapping view manual resolve** — Navigate to `/home/[account]/shipments/unmatched-pos`; pick the (b) row; assign a PO via combobox; click Confirm. Expected: row drops off the queue; pill cleared on list; `po_link_status='matched'`.
  - **(e) Auto-link via PO upload** — Re-upload an Unmatched row (or use a fresh one with `PO Number = LOV-XTEST2`); upload a PO batch containing `po_number = 'LOV-XTEST2'`. Expected: amber pill clears WITHOUT visiting the mapping view; one `po_shipment_links` row exists; `po_link_status='matched'`.
- **D-16 (Pre-UAT seed data):** Plan must include a seed step (SQL block or test PO batch CSV) that gives the user predictable rows to act on. Researcher: identify the cleanest seed mechanism — either an idempotent block in `seed.sql` (gated by env), a one-shot test fixtures file under `.planning/phases/47-...`, or just CSVs the user pastes during UAT. Implementer's call but document the pick.

### Deploy gates (Dev → QA → Prod)

- **D-17 (User-runs-push, three environments per MEMORY.md):** All `supabase db push` commands user-run — Claude never runs them. Sequence:
  1. **Dev (`fdzlhlgcytfcmgyelgme`)**: user runs `pnpm --filter web supabase db push`; user runs PgTAP suite (`supabase test db`); user runs `supabase db diff` and confirms no-op.
  2. **QA (`quphjipmrzdzfdjmktsb`)**: user runs `pnpm --filter web supabase db push --linked` (or equivalent for the linked env); user (or Nagi) runs all 5 UAT scenarios in QA browser; user confirms `db diff` no-op.
  3. **Prod (`kobqncidlxkzzsukdpzp`)**: user runs push; user confirms `db diff` no-op; no UAT in Prod (smoke confirmation only).
- **D-18 (Migration idempotency — defensive Phase 43 pattern):** Hand-written migration with `CREATE OR REPLACE FUNCTION` for both the trigger function and `kit.apply_po_mapping`; `GRANT EXECUTE` is idempotent by nature; RAISE NOTICEs at each major step (`[phase47] apply_po_mapping created`, `[phase47] resolve_po_mapping refactored`, `[phase47] trigger function extended with Path A`). Mirror schema files (`78-shipment-po-auto-link-trigger.sql`, the Phase 46 schema for `resolve_po_mapping`, and a NEW schema file for `kit.apply_po_mapping`) so `supabase db diff` produces a no-op post-deploy on every env.
- **D-19 (Rollback — re-deploy older trigger function):** No special rollback artifact. If a deploy goes wrong, the recovery is to `CREATE OR REPLACE` the prior function bodies (recoverable from git via the prior schema files). Document this one line in PLAN; no separate rollback migration needed.

### Path B descope artifact

- **D-20 (REQUIREMENTS already records the deferral; add a one-line backlog note):** REQUIREMENTS.md POOPT-AUTOLINK-05 already says "deferred to v1.13" — that's the canonical record. Plan must (a) cite that line in the Path B PgTAP-skip rationale, (b) add a single line to `.planning/deferred-items.md` referencing POOPT-AUTOLINK-05 + the schema reason (`purchase_orders` lacks container/HBL fields), and (c) NOT create a v1.13-PATH-B-DEFERRED.md ADR — overkill for a deferral that's already in two source docs.

### Verifier scope + milestone close

- **D-21 (Verifier covers v1.12 phase set, not just Phase 43):** ROADMAP §47 SC#5 says "`/gsd-verify-work 43` passes" — read as a typo / shorthand for the v1.12 phase set. Plan runs `/gsd-verify-work 43`, `44`, `45`, `46`, `47` sequentially (or whatever multi-phase invocation `/gsd-verify-work` supports). Researcher: confirm verify-work's multi-phase syntax; if it only takes one phase, the plan loops.
- **D-22 (Milestone close after all UAT + verifier green):** Sequence: Dev push → PgTAP green → QA push → Nagi UAT 5/5 → Prod push → all `/gsd-verify-work N` pass → `/gsd-complete-milestone v1.12`. Each gate is a checkbox in the phase plan; the milestone close is the final commit.

### Claude's discretion

- Exact RAISE NOTICE wording / counts in the migration (D-18) — implementer's call within Phase 43's pattern.
- Whether the loop in D-07 collapses to a set-based UPDATE+INSERT after performance review — researcher / implementer's call.
- Folder/path for the seed fixture in D-16 (`.planning/phases/47-.../fixtures/` vs `seed.sql` block vs CSV files) — implementer's call.
- Whether `kit.apply_po_mapping` lives in its own schema file (e.g., `apps/web/supabase/schemas/80-apply-po-mapping.sql`) or is appended to schema 78 — implementer's call; loose preference for a new file to keep schema 78 focused on the trigger.
- Exact icon / wording in the Path B deferred-items entry (D-20) — implementer's call.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Direct phase inputs
- `.planning/ROADMAP.md` lines 236–245 — Phase 47 goal, depends-on, requirements, 5 success criteria.
- `.planning/REQUIREMENTS.md` lines 64–82 — POOPT-AUTOLINK-01..05 + POOPT-DEPLOY-01..09 definitions; lines 125–138 status table. **D-01 update target: rewrite POOPT-AUTOLINK-01 to match ROADMAP (trigger-based).**
- `.planning/STATE.md` — current milestone status; Phase 46 corrective db-push-pending state must clear before Phase 47 UAT.

### Prior phase context (carries forward)
- `.planning/phases/42-shipment-upload-po-optional-with-deferred-auto-linking/42-CONTEXT.md` — D-04..D-07 trigger placement, naming, and SECURITY DEFINER + account-equality pattern; D-14 RAISE NOTICE migration discipline. **The structural template Phase 47 extends.**
- `.planning/phases/43-schema-foundation/43-CONTEXT.md` — D-07 NULL guard (preserved by D-11 here); D-08–D-11 idempotent migration pattern; D-12 PgTAP discipline.
- `.planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md` — pill labels for UAT evidence (amber = unmatched, grey = no_po).
- `.planning/phases/46-mapping-resolution-view/46-CONTEXT.md` — D-15 `resolve_po_mapping` PG function (D-04 here refactors it); D-25 PgTAP harness pattern; deferred section explicitly flagged Phase 47 reuse.

### Existing assets to reuse / refactor
- `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — **EXTENDED in this phase.** Trigger function `kit.trg_purchase_orders_auto_link_shipments()` gets the Path A block (D-07); existing INSERT block + NULL guard preserved verbatim.
- `apps/web/supabase/schemas/<phase-46-resolve-po-mapping-schema>.sql` — **REFACTORED in this phase.** `public.resolve_po_mapping(...)` keeps permission gate + precondition; body delegates to `kit.apply_po_mapping(...)` (D-04). Researcher: confirm exact filename from Phase 46 D-27.
- `kit.normalize_po_number(text)` (schema 78) — sole normalization helper; reused unchanged.
- `kit.set_created_by`, `kit.set_updated_by` triggers on `shipments` — present, but `kit.apply_po_mapping` deliberately leaves `updated_by` untouched (D-09).

### New files
- `apps/web/supabase/schemas/80-apply-po-mapping.sql` — **NEW**: `kit.apply_po_mapping(uuid, uuid, uuid)` SECURITY DEFINER helper (D-03). Researcher: confirm next free schema number (80 likely; verify against last-used in Phase 46).
- `apps/web/supabase/migrations/<timestamp>_phase47_path_a_auto_link.sql` — **NEW**: hand-written, idempotent, mirrors all three schema-file changes; RAISE NOTICEs (D-18).
- `apps/web/supabase/tests/phase47-path-a-auto-link.sql` — **NEW**: PgTAP suite covering the 7 assertion scenarios in D-12.
- `.planning/phases/47-auto-link-validation-uat-deploy/47-UAT.md` — **NEW**: 5-scenario UAT checklist + observed-behavior notes (D-14, D-15).
- `.planning/phases/47-auto-link-validation-uat-deploy/fixtures/<seed>.{sql,csv}` — **NEW (optional)**: predictable UAT seed data (D-16) — implementer's call on shape and location.

### Modified files
- `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — D-07 Path A block added below existing INSERT.
- Phase 46's `resolve_po_mapping` schema file — body refactored to delegate to `kit.apply_po_mapping` (D-04).
- `.planning/REQUIREMENTS.md` line 66 — POOPT-AUTOLINK-01 wording aligned to ROADMAP (trigger-based).
- `.planning/deferred-items.md` — single line referencing POOPT-AUTOLINK-05 / Path B v1.13 deferral (D-20).

### Schema / RLS / permissions reference
- `apps/web/supabase/schemas/06-roles-permissions.sql` — `has_permission` helper (used by `resolve_po_mapping`, NOT by `kit.apply_po_mapping`).
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — junction table; `(purchase_order_id, shipment_id)` unique constraint that ON CONFLICT relies on (D-03 step 3, D-10).
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql` — `shipments` table; nullable `po_number`, `raw_po_reference`, `po_link_status` columns Phase 43 added.
- `apps/web/supabase/schemas/79-shipment-po-link-status.sql` (Phase 43) — enum + column definitions.

### Generated types
- `apps/web/lib/database.types.ts` — after migration push + typegen, `kit.apply_po_mapping` and the refactored `resolve_po_mapping` should both surface under `Database['public']['Functions']` (or `kit` schema if exposed; researcher: confirm `kit` schema visibility in `config.toml` `api.schemas` — currently `["public", "storage", "graphql_public"]`, so `kit` functions are NOT typegen'd — fine, they're called from SQL and from `resolve_po_mapping`).

### Three-environment refs (from MEMORY.md)
- Dev project ref: `fdzlhlgcytfcmgyelgme`
- QA project ref: `quphjipmrzdzfdjmktsb`
- Prod project ref: `kobqncidlxkzzsukdpzp`
- Known schema drift — defensive idempotent migration pattern is mandatory per `project_supabase_envs.md`.

</canonical_refs>

<code_context>
## Reusable Assets and Patterns

- **`kit.trg_purchase_orders_auto_link_shipments()`** (schema 78) — already SECURITY DEFINER, row-level, account-scoped, NULL-guarded. Extension is additive — preserve existing INSERT block; append the Path A FOR loop after it.
- **`public.resolve_po_mapping(...)`** (Phase 46 D-15) — refactor target. Keeps permission gate; body shrinks to delegate to `kit.apply_po_mapping`. PgTAP regression assertion D-12 #7 proves the user-path still works.
- **`kit.normalize_po_number(text)`** (schema 78) — sole normalization helper. Reuse unchanged in the Path A SELECT and the ambiguity-guard NOT EXISTS.
- **Phase 42 migration template** — `20260429231314_phase42_shipment_po_auto_link.sql` is the structural reference for hand-written, idempotent, RAISE-NOTICE-instrumented migrations against three drift-prone envs.
- **Phase 43 PgTAP discipline** — `phase43-po-optional-schema.sql` and the harness pattern under `apps/web/supabase/tests/` are the model for `phase47-path-a-auto-link.sql`.
- **Phase 46 vitest harness** — `mapping-actions.test.ts` covers `resolve_po_mapping` happy/error paths. After D-04 refactor, the tests should keep passing without changes (the JS-side surface didn't move) — that's the regression signal.
- **Phase 45/46 manual UAT pattern** — checkbox table in `<phase>-UAT.md` with observed-behavior notes; no screenshots, no Playwright. D-14 mirrors this.

</code_context>

<deferred>
## Noted for Later

- **Path B (`no_po` rows auto-linked via Container Number / HBL Number)** — v1.13. `purchase_orders` lacks `container_number` / `shipment_number` columns; schema work + matching logic both deferred. Manual mapping view (Phase 46) covers `no_po` rows in v1.12.
- **Set-based collapse of the D-07 FOR loop** — performance optimization; revisit only if PO-batch size grows to where per-row trigger latency becomes user-visible.
- **Audit-log entry on auto-link** — if `shipment_audit_log` should record auto-link events distinctly from manual `resolve_po_mapping` calls, add a write to `kit.apply_po_mapping`. Carries forward Phase 46's deferred audit-log item.
- **Unique constraint on `(account_id, normalize(po_number))` in `purchase_orders`** — would close the D-08 multi-PO-in-same-batch race definitively. Larger schema change; consider in v1.13 if the PgTAP assertion for that scenario surfaces real-world flakiness.
- **`/gsd-verify-work` multi-phase syntax** — if it only takes one phase, document the looping in PLAN. If a multi-phase form exists, capture it during research for future milestone closes.

</deferred>
