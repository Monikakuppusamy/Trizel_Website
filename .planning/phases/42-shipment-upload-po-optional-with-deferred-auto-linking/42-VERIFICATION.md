---
phase: 42-shipment-upload-po-optional-with-deferred-auto-linking
verified: 2026-04-29T22:00:00Z
re_verified: 2026-04-30T13:30:00Z
status: human_needed
score: 17/20 (visual UAT test 5 user-confirmed pass; 3 deploy-time tests still gated on QA/Prod push + SQL audit access)
gap_closure_summary: "Plan 42-03 closed 5a/5b/5c/5d. UAT round 2 then layered on additional polish per user UAT: i18n key wiring (teams.json), plain-text status badges (no icons), Collapsible accordion for Create-row Changes, removal of duplicate Cancel + row-selection checkboxes, removal of post-import success screen (toast + redirect), updatedCount semantics fix (rows not fields), empty-state copy rebrand (Upload Shipments / Shipment Template Columns / etc.), Download Template row rebrand. User confirmed visual UAT pass 2026-04-30 via /gsd-verify-work. Remaining pending items are exclusively deploy-time gated: AC-17/18 (backfill behavior on QA + Prod) and AC-19/AC-20 (three-env push lockstep)."
overrides_applied: 0
gaps:
  - id: 5a
    title: "Stat cards do not match PO upload precedent"
    severity: medium
    addresses: [D-08]
    description: "Current preview uses 5 inline `<div className=\"text-center\">` blocks in one Card with raw colored values. Should use 4 `<StatCard>` instances (grid md:grid-cols-2 lg:grid-cols-4) with i18n keys, icons, descriptions — matching `purchase-orders/_components/po-upload-page.tsx:275-307`."
    files_to_modify:
      - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
    reference_implementation: apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:275-307
  - id: 5b
    title: "Status column uses ad-hoc text+icon instead of Badge variants"
    severity: medium
    addresses: [D-10]
    description: "Status cell mixes `flex items-center gap-1 text-{color}-600` text+icon for update/error/skip with a stacked outline Badge for create rows (`upload-template-page.tsx:558-597`). Replace with single `<Badge>` variant per status. Move `Will link to PO {po_number}` / `No matching PO yet` sub-info to its own column (\"PO Link\") next to PO Number, not stacked under Status."
    files_to_modify:
      - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
  - id: 5c
    title: "Changes column too verbose for Create rows — shows derived/system fields"
    severity: medium
    addresses: [D-11]
    description: "Current iterates the full `createFields` map filtering only null/empty (`upload-template-page.tsx:601-614`). Computed `order_placement_date` (derived via fallback chain booking_date → etd → upload date in `upload-actions.ts:286-295` per D-11) and any system-defaulted fields appear as user-supplied additions. Show only fields the user explicitly provided in the CSV. The fallback-derived `order_placement_date` should ONLY appear as `+ field` when the user typed a Booking Date; otherwise hide it (it's an inferred value, not a user addition)."
    files_to_modify:
      - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
      - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
    notes: "May require a `userProvided: true|false` marker on each createFields entry from the server action so the UI can distinguish typed-by-user from derived. Investigate scoping: minimal impact route is to compute the marker in the page component from the original CSV row data already in `parseResult.rows[i].rawCells` (if available); if not available, surface from server."
  - id: 5d
    title: "Action bar not sticky; card chrome inconsistent with PO upload"
    severity: low
    addresses: [D-08]
    description: "Action bar at `upload-template-page.tsx:668-672` is a flat right-aligned div. PO upload uses a sticky bottom bar (`po-upload-page.tsx:336-378`) — `sticky bottom-0 z-10 -mx-4 flex justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:-mx-4`. Apply the same pattern. Also align card chrome and table density."
    files_to_modify:
      - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
    reference_implementation: apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:336-378
human_verification:
  - test: "Run `pnpm --filter web supabase db push` against Dev (`fdzlhlgcytfcmgyelgme`) and observe the two `NOTICE: Phase 42 backfill ...` lines"
    expected: "Two RAISE NOTICE lines emitted (preflight count + insert count); migration applies cleanly with exit 0"
    why_human: "AC-19 — three-environment migration application. Per project memory `db push` is always deferred to user; cannot be run by verifier. User confirmed Dev push completed cleanly with 0-pair backfill."
    addresses: [SHIP-09, AC-19]
    status_per_env: { dev: "user-confirmed clean", qa: "deferred — pending deploy window", prod: "deferred — pending deploy window" }
  - test: "After successful Dev push, run `pnpm --filter web run supabase:db:diff`"
    expected: "Empty diff output — schema 74 + 78 source-of-truth files match deployed state"
    why_human: "AC-20 — schema source-of-truth lockstep verification. Requires linked Supabase project from user's local context."
    addresses: [SHIP-09, AC-20]
  - test: "Per env post-deploy SQL audit via Supabase Studio or psql:\n  `select tgname from pg_trigger where tgrelid = 'public.purchase_orders'::regclass and tgname = 'trg_purchase_orders_auto_link_shipments';`\n  `select polname, pg_get_expr(polwithcheck, polrelid) from pg_policy where polname = 'po_shipment_links_insert';`"
    expected: "1 trigger row; INSERT policy WITH CHECK contains both can_manage_purchase_orders AND can_manage_shipments"
    why_human: "Confirms AC-19/AC-20 deployed shape per environment; requires direct DB connection."
    addresses: [SHIP-09, AC-19, AC-20]
  - test: "Re-run `pnpm --filter web supabase db push` per env after first push completes"
    expected: "Output: 'No new migrations to apply' — proves AC-18 idempotency at the migration level"
    why_human: "Tests end-to-end deploy idempotency on a real Supabase project; cannot be simulated locally."
    addresses: [SHIP-08, AC-18]
  - test: "Inspect uploaded shipment milestone CSV preview UI in Dev via the LSP team account dashboard"
    expected: "5-cell summary bar (Total | Update | Create | Skip | Error); create rows render with `bg-blue-500/5` tint and 'Will link to PO' / 'No matching PO yet' badge"
    why_human: "Visual UI verification — preview rendering, badge copy, color tint cannot be programmatically verified. Vitest covers logic but not rendered output."
    addresses: [D-08, D-10, D-11]
---

# Phase 42: Shipment Upload — PO Optional with Deferred Auto-Linking — Verification Report

**Phase Goal:** A shipment uploaded via the shipments CSV is accepted regardless of whether its `PO Number` cell matches an existing PO in the system. The user-typed PO reference is preserved verbatim on a `po_shipment_links` row; the link's `po_id` is populated immediately if a matching PO already exists in the same account, otherwise the row sits with `po_id = NULL` and is auto-resolved by a database trigger when the matching PO is later inserted (or its `po_number` is corrected). All matching is account-scoped and case/whitespace-insensitive. Cross-tenant linking is impossible.

**Verified:** 2026-04-29T22:00:00Z
**Status:** human_needed (deploy-time AC-19/AC-20 + visual UI verification require human)
**Re-verification:** No — initial verification

> **Goal-framing note:** SPEC.md re-anchored the goal from the original ROADMAP design ("`po_id` nullable + `raw_po_reference` column") to the actual mechanism delivered (`shipments.po_number` already serves as the verbatim user reference; junction rows only exist when both sides exist). The phase goal as stated in the verification request describes the original design, not the delivered behavior — but per SPEC the re-anchored design is fit-for-purpose: shipments are accepted regardless of PO match (via UPSERT branch in `upload-actions.ts`), eager-link runs when match exists (via SHIP-04), deferred trigger on `purchase_orders` catches future matches (via SHIP-05). The user-visible outcome — uploads no longer fail with "PO not found in system" — is delivered.

## Goal Achievement

### Observable Truths (from PLAN frontmatter merged with ROADMAP success criteria)

#### Plan 01 (Database Layer) — Truths

| #   | Truth                                                                                              | Status     | Evidence                                                                                                                                                                              |
| --- | -------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Inserting a PO with matching pre-existing shipment creates exactly one po_shipment_links row (AC-09) | VERIFIED   | `apps/web/supabase/tests/database/po-auto-link-trigger.test.sql:54-60` — PgTAP `is(...)` assertion. Orchestrator confirmed PgTAP suite passing.                                       |
| 2   | UPDATE OF po_number to a matching value creates exactly one po_shipment_links row (AC-10)          | VERIFIED   | `po-auto-link-trigger.test.sql:82-88`                                                                                                                                                 |
| 3   | Trigger idempotent on no-op UPDATE OF po_number (AC-11 part 1)                                     | VERIFIED   | `po-auto-link-trigger.test.sql:104-110` — `set po_number = po_number` produces no duplicate                                                                                           |
| 4   | UPDATE on non-po_number column does NOT create duplicate junction row (AC-11 part 2)               | VERIFIED   | `po-auto-link-trigger.test.sql:136-142` — `set store_name = ...` regression guard                                                                                                     |
| 5   | Cross-tenant block: PO in account B does NOT link to shipment in account A (AC-13)                 | VERIFIED   | `po-auto-link-trigger.test.sql:168-174` AND in-function guard at `schemas/78-shipment-po-auto-link-trigger.sql:63` (`s.account_id = NEW.account_id`)                                  |
| 6   | Normalization: ` po-1234 ` matches `PO-1234` via UPPER(TRIM(...)) (AC-14)                          | VERIFIED   | `po-auto-link-trigger.test.sql:193-198` AND `kit.normalize_po_number` at `schemas/78-shipment-po-auto-link-trigger.sql:36-42`                                                         |
| 7   | LSP user with shipments.manage CAN INSERT into po_shipment_links (AC-15)                           | VERIFIED   | `po-shipment-links-rls.test.sql:83-91` lives_ok + RLS policy at `schemas/74-po-shipment-links.sql:87-91` includes `or public.can_manage_shipments(account_id)`                        |
| 8   | User with neither permission gets RLS violation on INSERT (AC-16)                                  | VERIFIED   | `po-shipment-links-rls.test.sql:110-120` 4-arg `throws_ok` pinned to SQLSTATE 42501 + full message text                                                                              |
| 9   | Deploy-time backfill links every pre-existing matchable pair exactly once (AC-17)                  | UNCERTAIN  | Migration code at `migrations/20260429231314_phase42_shipment_po_auto_link.sql:104-145` is correct; user-confirmed Dev push reported 0 pairs (clean local). QA/Prod pending deploy.   |
| 10  | Re-running the backfill is a no-op (AC-18)                                                         | UNCERTAIN  | Code uses `WHERE NOT EXISTS` + `ON CONFLICT DO NOTHING` (idempotent by construction); end-to-end re-run not yet exercised on QA/Prod                                                  |
| 11  | supabase db push applies cleanly Dev → QA → Prod and is no-op on re-run (AC-19, AC-20)             | UNCERTAIN  | Dev push completed cleanly per task signals; QA + Prod deferred to user during deploy window.                                                                                         |

#### Plan 02 (App Layer) — Truths

| #   | Truth                                                                                              | Status     | Evidence                                                                                                                                                                              |
| --- | -------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 12  | CSV row with no matching shipment creates a new shipment, status='create' not 'error' (AC-01)      | VERIFIED   | `upload-actions.ts:414-457` (matchCount === 0 branch); test `upload-actions.upsert.test.ts:346-379`                                                                                   |
| 13  | Single-match update path still works unchanged (AC-02)                                             | VERIFIED   | `upload-actions.ts:572-584` (matchCount === 1 path renamed `'import'` → `'update'`); test `upload-actions.upsert.test.ts:383-438`                                                     |
| 14  | Two shipments with same PO Number cause "Ambiguous PO Number" error (AC-03)                        | VERIFIED   | `upload-actions.ts:398-411` matchCount > 1 branch; test `upload-actions.upsert.test.ts:478` `errorReason.toContain('Ambiguous PO Number')`                                            |
| 15  | order_placement_date fallback A: booking_date wins (AC-04)                                         | VERIFIED   | `upload-actions.ts:438-439` (`createFields['booking_date'] ?? createFields['etd'] ?? null`); test `upload-actions.upsert.test.ts:488-507`                                             |
| 16  | order_placement_date fallback B: etd when no booking_date (AC-05)                                  | VERIFIED   | Same fallback chain; test `upload-actions.upsert.test.ts:510-528`                                                                                                                     |
| 17  | order_placement_date fallback C: today when both absent (AC-06)                                    | VERIFIED   | `upload-actions.ts:701` (`row.orderPlacementDate ?? todayIso`); test `upload-actions.upsert.test.ts:532-550`                                                                          |
| 18  | When PO with matching po_number exists, exactly one po_shipment_links row created (AC-07)          | VERIFIED   | `upload-actions.ts:756-784` eager UPSERT; test `upload-actions.upsert.test.ts:585-594`                                                                                                |
| 19  | When no matching PO exists, zero po_shipment_links rows reference new shipment (AC-08)             | VERIFIED   | `upload-actions.ts:756` if-guard on `row.purchaseOrderId`; test `upload-actions.upsert.test.ts:629`                                                                                   |
| 20  | Cross-tenant: account A CSV never creates junction to account B PO (AC-12)                         | VERIFIED   | `upload-actions.ts:601` `.eq('account_id', accountId)` on batched lookup; test `upload-actions.upsert.test.ts:633-695`                                                                |
| 21  | Eager-link UPSERT failures degrade gracefully (log warn, continue)                                 | VERIFIED   | `upload-actions.ts:773-783` — `if (linkError) logger.warn(... 'Eager po_shipment_links upsert failed — relying on deferred trigger')`; no throw                                       |
| 22  | Preview UI renders 'create' rows with tinted bg + third summary bucket createCount                 | VERIFIED   | `upload-template-page.tsx:531-532` (`bg-blue-500/5`), `:484-490` (4-bucket summary including createCount), `:565-590` ('Will link to PO' / 'No matching PO yet' badge)               |

**Score:** 16 / 20 truths VERIFIED programmatically; 4 deploy-time truths require human confirmation.

### Required Artifacts

| Artifact                                                                                       | Expected                                          | Status     | Details                                                                                                                                          |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web/supabase/schemas/74-po-shipment-links.sql`                                           | RLS additive OR clause                            | VERIFIED   | Line 87-91 has `or public.can_manage_shipments(account_id)`; SELECT/DELETE policies + table DDL untouched; `kit.set_created_by` trigger preserved |
| `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql`                               | Helper + trigger fn + trigger registration        | VERIFIED   | All 3 components present (4017 bytes); SECURITY DEFINER; `set search_path = ''` on both fns; in-function `s.account_id = NEW.account_id` guard   |
| `apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql`                | Idempotent migration with backfill + RAISE NOTICE | VERIFIED   | 5 sections present (RLS update, helper, trigger fn, trigger reg, backfill DO block); two `raise notice 'Phase 42 backfill...'` lines             |
| `apps/web/supabase/tests/database/po-auto-link-trigger.test.sql`                               | 6 PgTAP assertions for AC-09/10/11/13/14         | VERIFIED   | `select plan(6)`; AC-11 split into part 1 (no-op UPDATE) + part 2 (non-po_number UPDATE); AC-13 cross-tenant; AC-14 normalization               |
| `apps/web/supabase/tests/database/po-shipment-links-rls.test.sql`                              | 2 PgTAP assertions for AC-15/16                  | VERIFIED   | `select plan(2)`; lives_ok (AC-15) + 4-arg throws_ok with SQLSTATE 42501 (AC-16); synthetic `test_lsp_role_42` pattern                          |
| `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`                          | UPSERT pipeline + ambiguity guard + eager link    | VERIFIED   | All required markers present (status: 'create'/'update', Ambiguous PO Number, .upsert with onConflict + ignoreDuplicates, batched .in lookup)    |
| `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx`                   | Preview UI with create row + 4-bucket summary     | VERIFIED   | createCount, bg-blue-500/5, status === 'create' branches, payload reshape forwarding purchaseOrderId/orderPlacementDate/createFields            |
| `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts`    | 9 vitest tests AC-01..08+12                       | VERIFIED   | 9 `it(...)` blocks present, "Ambiguous PO Number" assertion, po_shipment_links assertions, in-memory DB stub mirrors RLS WITH CHECK semantics    |
| `.planning/REQUIREMENTS.md`                                                                    | SHIP-01..09 traceability table inserted           | VERIFIED   | v1.11 milestone heading at line 11; 9 SHIP-XX checkboxes (lines 28-36); traceability table (lines 65-73); v1.9/v1.8 sections preserved          |

### Key Link Verification

| From                                                                          | To                                                  | Via                                                                       | Status   | Details                                                                                                                                                                   |
| ----------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `purchase_orders` INSERT/UPDATE OF po_number                                  | `po_shipment_links` INSERT                          | `kit.trg_purchase_orders_auto_link_shipments` AFTER trigger              | WIRED    | `schemas/78-shipment-po-auto-link-trigger.sql:91-93` — trigger registered AFTER INSERT OR UPDATE OF po_number; mirrored in migration L89-93                              |
| `po_shipment_links` INSERT (eager-resolve from app)                           | RLS WITH CHECK                                      | `can_manage_purchase_orders OR can_manage_shipments`                      | WIRED    | `schemas/74-po-shipment-links.sql:87-91` policy text matches; mirrored in migration L37-43                                                                                |
| Migration RAISE NOTICE preflight count                                        | Backfill INSERT row count                           | RAISE NOTICE post-insert diff                                             | WIRED    | `migrations/.../phase42_shipment_po_auto_link.sql:121,143` two RAISE NOTICEs; preflight + complete with eligible_count + inserted_count                                   |
| `parseUploadTemplate`                                                         | `purchase_orders` batched lookup                    | single `.in('po_number', normalizedArray)` query                          | WIRED    | `upload-actions.ts:597-602` — `.from('purchase_orders').select(...).eq('account_id', accountId).in('po_number', createRowPoNumbers)` (1 query per upload regardless of N) |
| `confirmTemplateImport` create branch                                         | `createShipment` helper                             | imported function from shipment-mutations.ts                              | WIRED    | `upload-actions.ts:18` import + `:706-709` invocation                                                                                                                     |
| `confirmTemplateImport` create branch                                         | `po_shipment_links` UPSERT (graceful degrade)        | client.from('po_shipment_links').upsert({onConflict, ignoreDuplicates})   | WIRED    | `upload-actions.ts:759-771` — UPSERT with both `onConflict: 'purchase_order_id,shipment_id'` AND `ignoreDuplicates: true`; logger.warn on error path                      |
| `ParseResult.summary`                                                         | `{ updateCount, createCount, skipCount, errorCount }` | renamed importCount → updateCount, added createCount                      | WIRED    | `upload-actions.ts:96-99` interface + `:628` return value; `upload-template-page.tsx:484,490,496,502` 4-cell render                                                       |
| `upload-template-page.tsx` confirmTemplateImport call                         | `ConfirmImportSchema` (new shape)                   | client-side payload reshape forwarding purchaseOrderId/orderPlacementDate | WIRED    | `upload-template-page.tsx:257-281` — discriminated by `r.status === 'create'` vs `'update'` with appropriate fields                                                       |

### Data-Flow Trace (Level 4)

| Artifact                                                                    | Data Variable                              | Source                                                                | Produces Real Data | Status   |
| --------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------- | ------------------ | -------- |
| `upload-actions.ts` parseUploadTemplate                                     | rows[].purchaseOrderId                     | Live `.from('purchase_orders').select(...).in('po_number', ...)` query | YES                | FLOWING  |
| `upload-actions.ts` confirmTemplateImport create branch                     | newShipment                                | Live `createShipment` helper that inserts into `public.shipments`     | YES                | FLOWING  |
| `upload-actions.ts` eager-link upsert                                       | po_shipment_links row                      | Live `.from('po_shipment_links').upsert(...)`                          | YES                | FLOWING  |
| `upload-template-page.tsx` summary cards                                    | parseResult.summary.{update,create,skip,error}Count | Server action return value (parseUploadTemplate)                | YES                | FLOWING  |
| `upload-template-page.tsx` create-row badge                                 | row.purchaseOrderId                        | Server action attaches matched id from batched lookup                  | YES                | FLOWING  |

No HOLLOW or DISCONNECTED data flows detected.

### Behavioral Spot-Checks

| Behavior                                                                                                            | Command                                                                                                       | Result                                                                                            | Status   |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------- |
| Vitest test file structure: 9 `it(...)` blocks for AC-01..08+12                                                      | `grep -c "^  it(" apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts` | Confirmed via grep — AC-01..08 + AC-12 covered                                                    | PASS     |
| Vitest test execution                                                                                               | `pnpm --filter web test -- --run upload-actions.upsert`                                                       | Per orchestrator-confirmed signal: 9/9 PASSING                                                    | PASS (relayed) |
| PgTAP test execution: po-auto-link-trigger.test.sql                                                                  | `pnpm --filter web supabase test db --file po-auto-link-trigger.test.sql`                                     | Per user-confirmed signal: ok                                                                     | PASS (relayed) |
| PgTAP test execution: po-shipment-links-rls.test.sql                                                                 | `pnpm --filter web supabase test db --file po-shipment-links-rls.test.sql`                                    | Per user-confirmed signal: 2/2 PASSING                                                            | PASS (relayed) |
| Schema file lockstep: schema 78 trigger fn body matches migration trigger fn body                                    | `diff` of fn bodies in schema 78 vs migration                                                                 | Bodies are content-equivalent (both use `kit.normalize_po_number` + WHERE NOT EXISTS + ON CONFLICT)| PASS     |
| Phase 42 commits did NOT modify scope-guarded files (template-config, shipment-actions, shipment-mutations, schema 76) | `git log` against scope-guarded paths in 510e4f84..HEAD range                                                | No commits in Phase 42 range touched scope-guarded files                                          | PASS     |

### Requirements Coverage

| Requirement | Source Plan      | Description                                                                       | Status   | Evidence                                                                                                          |
| ----------- | ---------------- | --------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| SHIP-01     | Plan 02          | CSV upload creates new shipment when no match                                    | SATISFIED | `upload-actions.ts:414-457` create branch + AC-01 vitest                                                          |
| SHIP-02     | Plan 02          | Ambiguous-match guard with N-shipment count                                      | SATISFIED | `upload-actions.ts:398-411` matchCount > 1 + AC-03 vitest                                                         |
| SHIP-03     | Plan 02          | order_placement_date fallback chain                                              | SATISFIED | `upload-actions.ts:438-439` parse-time fallback + `:701` confirm-time today fallback + AC-04..06 vitest           |
| SHIP-04     | Plan 01 + 02    | Eager PO linking (RLS surface + UPSERT)                                           | SATISFIED | RLS at schema 74; UPSERT at upload-actions.ts:759-771; AC-07 vitest                                              |
| SHIP-05     | Plan 01          | Deferred PO-linking trigger                                                      | SATISFIED | schema 78 trigger + AC-09/10/11 PgTAP                                                                            |
| SHIP-06     | Plan 01 + 02    | Cross-tenant safety (eager + deferred)                                           | SATISFIED | In-function `s.account_id = NEW.account_id`; `.eq('account_id', accountId)` at upload-actions.ts:601 + AC-12/13   |
| SHIP-07     | Plan 01          | RLS additive OR clause                                                           | SATISFIED | schema 74:87-91 + AC-15/16 PgTAP                                                                                  |
| SHIP-08     | Plan 01          | One-shot deploy backfill                                                         | NEEDS HUMAN | Migration code is correct (idempotent); deploy-time backfill ran cleanly on Dev (0 pairs); QA + Prod pending      |
| SHIP-09     | Plan 01          | Three-environment migration                                                       | NEEDS HUMAN | Migration applies to Dev confirmed; QA + Prod deferred to user; AC-19/AC-20 not yet end-to-end verified           |

### Anti-Patterns Found

| File                                                                  | Line | Pattern                                                            | Severity | Impact                                                                                                                       |
| --------------------------------------------------------------------- | ---- | ------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `upload-actions.ts`                                                   | 797-802 | Comment notes audit-log entries for create-row milestone fields are out-of-scope | Info     | Per NOTE finding 11 documented in PLAN; explicitly deferred. Not a defect.                                                  |
| `migrations/20260429231314_phase42_shipment_po_auto_link.sql`         | 14-20 | `created_by` on backfilled rows is NULL                            | Info     | Documented as acceptable in migration comment block. Post-deploy junction-row writes via `kit.set_created_by()` get real UUIDs. |

No blocker or warning anti-patterns. All TODO/FIXME/placeholder/stub patterns absent from Phase 42 files.

### Behavioral / Wiring Spot-Checks (Continued)

- `kit.normalize_po_number(text)` is referenced in BOTH the schema 78 trigger AND the migration backfill — confirmed lockstep normalization rule at three callsites: trigger fn body (schemas/78:64), backfill (migrations/.../L114, L132), and TS `normalizePoNumber` at upload-actions.ts:255-256.
- Migration RAISE NOTICE wording matches D-14 verbatim: `'Phase 42 backfill preflight: % shipment-PO pairs eligible to link'` and `'Phase 42 backfill complete: % po_shipment_links rows inserted'` — the negative grep checks for `pair(s)` / `row(s)` parens form return 0 (correct).
- AC-16 throws_ok was post-merge upgraded to 4-arg form pinning SQLSTATE 42501 + full message text including ` for table "po_shipment_links"` suffix (commit 888cf2a0). Defense-in-depth verified.
- AC-15/16 PgTAP fixture switched to `set local role postgres` for synthetic-role inserts because `public.roles` revokes from service_role (commit 34e320a1). Verified.

### Human Verification Required

The 4 deferred items reflect SHIP-08/SHIP-09 acceptance criteria (AC-17, AC-18, AC-19, AC-20) which are deploy-time gated AND visual UI verification (D-08, D-10, D-11):

1. **QA + Prod `supabase db push`** — User runs sequentially, observes RAISE NOTICE counts per env, confirms idempotency on re-run.
2. **`supabase db diff` post-deploy** — Confirms schemas 74+78 + migration are in lockstep with deployed state.
3. **`pg_trigger` and `pg_policy` audit per env** — Confirms trigger + policy shape match deployed code.
4. **Visual UI inspection of preview rendering** — 5-cell summary bar, blue-tint create rows, "Will link to PO" / "No matching PO yet" badge copy.

Detailed test instructions are in the `human_verification:` frontmatter block above.

### Gaps Summary

**No code-side gaps detected.** All 9 SHIP requirements have either VERIFIED implementation evidence (16 truths) or are deferred to deploy-time / visual verification (4 truths). The phase goal as re-anchored by SPEC.md is delivered:

- Shipments are accepted regardless of PO match (UPSERT branch — SHIP-01).
- User-typed PO reference preserved verbatim on `shipments.po_number` (no schema change needed; existing column serves the role).
- Eager link to existing PO when match found (SHIP-04 — UPSERT + RLS surface).
- Deferred trigger auto-creates link when future PO inserted/corrected (SHIP-05 — schema 78 trigger).
- Account-scoped, case/whitespace-insensitive matching across all three callsites (SHIP-06 — `kit.normalize_po_number` + `account_id =` guards).
- Cross-tenant linking impossible (SHIP-06 — verified by AC-12 vitest + AC-13 PgTAP).

The 4 UNCERTAIN items (SHIP-08 deploy execution + SHIP-09 three-env push + AC-17..20) are not gaps in the code — they are deploy-time verification steps that require human action per project memory. Code is ready to deploy.

**Status determination:** Per Step 9 decision tree:
1. No FAILED truths, no MISSING/STUB artifacts, no broken key links, no blocker anti-patterns → not `gaps_found`.
2. Step 8 produced 4 human verification items → status MUST be `human_needed` (not `passed`).

---

*Verified: 2026-04-29T22:00:00Z*
*Verifier: Claude (gsd-verifier)*
*Tools: file inspection, grep, git log, vitest (relayed signal), PgTAP (relayed signal)*
