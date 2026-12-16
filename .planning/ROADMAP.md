# Roadmap: Trizel Shipment Tracking

## Milestones

- ✅ **v1.0 Shipment Tracking Module** - Phases 1-5 (shipped 2026-03-06)
- ✅ **v1.1 Rate Cards Production Cleanup** - Phases 6-7 (shipped 2026-03-04)
- ✅ **v1.2 R1 Hierarchy Drill-Down** - Phases 8-13 (shipped 2026-03-08)
- ✅ **v1.3 R2 Document Management** - Phases 14-19 (shipped 2026-03-11)
- ✅ **v1.5 UAT In-App Feedback Button** - Phases 20-23 (shipped 2026-03-27)
- ✅ **v1.6 PO Intake Module** - Phases 24-29 (shipped 2026-03-30)
- ✅ **v1.7 Owner Role Permissions** - Phase 30 (shipped 2026-04-12)
- 🚧 **v1.8 Password Recovery Token Fix** - Phase 31 (UAT pending)
- 🚧 **v1.9 Super Admin Delete User FK Migration** - Phase 32 (planning)
- ✅ **v1.10 TRZ-13 Multi-PO Upload** - Phases 33-41 (shipped 2026-04-26)
- 🚧 **v1.11 Shipment Upload PO Optional + Deferred Linking** - Phase 42 (code complete 2026-04-29; QA/Prod deploy + visual UAT pending)
- 🔵 **v1.12 ENH-ST-002 PO Optional on Shipment Upload** - Phases 43-47 (planning 2026-05-01; deadline Tue 05 May 2026)
- 🔵 **v1.13 Invoice Hardening** - Phases 48-50 (planning 2026-05-15)

## Phases

<details>
<summary>✅ v1.0 Shipment Tracking Module (Phases 1-5) — SHIPPED 2026-03-06</summary>

5 phases, 16 plans across 7 days. Archived to `.planning/milestones/v1.0-ROADMAP.md`.

</details>

<details>
<summary>✅ v1.1 Rate Cards Production Cleanup (Phases 6-7) — SHIPPED 2026-03-04</summary>

2 phases, 3 plans across 2 days. Archived to `.planning/milestones/v1.1-ROADMAP.md`.

</details>

<details>
<summary>✅ v1.2 R1 Hierarchy Drill-Down (Phases 8-13) — SHIPPED 2026-03-08</summary>

6 phases, 12 plans across 3 days. Archived to `.planning/milestones/v1.2-ROADMAP.md`.

</details>

<details>
<summary>✅ v1.3 R2 Document Management (Phases 14-19) — SHIPPED 2026-03-11</summary>

6 phases, 11 plans across 2 days. Archived to `.planning/milestones/v1.3-ROADMAP.md`.

</details>

<details>
<summary>✅ v1.5 UAT In-App Feedback Button (Phases 20-23) — SHIPPED 2026-03-27</summary>

4 phases, 4 plans across 2 days. Archived to `.planning/milestones/v1.5-ROADMAP.md`.

</details>

<details>
<summary>✅ v1.6 PO Intake Module (Phases 24-29) — SHIPPED 2026-03-30</summary>

6 phases, 11 plans across 3 days. Archived to `.planning/milestones/v1.6-ROADMAP.md`.

</details>

<details>
<summary>✅ v1.7 Owner Role Permissions (Phase 30) — SHIPPED 2026-04-12</summary>

1 phase, 2 plans across 1 day. Archived to `.planning/milestones/v1.7-ROADMAP.md`.

</details>

### v1.8 Password Recovery Token Fix (Phase 31) — UAT PENDING

- [x] **Phase 31: Scanner-Proof Password Recovery** — Introduce `/auth/reset-password-accept` server route that mints a fresh recovery token on real user click and update Supabase Auth email templates in Dev/QA/Prod to use the new route. (completed 2026-04-17)

### v1.9 Super Admin Delete User FK Migration (Phase 32) — IN PROGRESS

- [ ] **Phase 32: Super Admin Delete User FK Migration (TRZ-7)** — Add `ON DELETE CASCADE` / `ON DELETE SET NULL` FK actions to the ~15 domain-table columns referencing `auth.users(id)` without cascade, so `auth.admin.deleteUser()` no longer fails with SQLSTATE 23503 on real production users. Service-layer error surfacing already landed on `fix/trz7-delete-user-fk` (commit 98008cb6); this phase ships the database migration.

<details>
<summary>✅ v1.10 TRZ-13 Multi-PO Upload (Phases 33-41) — SHIPPED 2026-04-26</summary>

9 phases, 19/20 plans across 5 days. Plan 36-02 (Playwright e2e) deferred post-go-live. Archived to `.planning/milestones/v1.10-ROADMAP.md`.

</details>

### v1.11 Shipment Upload PO Optional + Deferred Linking (Phase 42) — CODE COMPLETE 2026-04-29

- [x] **Phase 42: Shipment Upload — PO Optional with Deferred Auto-Linking** — Stop hard-rejecting shipment upload rows whose `PO Number` cell doesn't match an existing PO. Eagerly resolve at upload time when the PO already exists in the same account, and add an INSERT/UPDATE-OF-po_number trigger on POs that auto-creates the junction row when the PO later arrives. Account-scoped normalized match (`UPPER(TRIM(x))`). Code-side complete 2026-04-29 (16/20 must-haves verified; 4 deploy-time gated in 42-HUMAN-UAT.md — QA/Prod push, schema-diff, visual UI). **Note:** The original framing ("`raw_po_reference` column on `po_shipment_links`") was superseded by SPEC.md — `shipments.po_number` already serves that role; no new column needed.

### v1.12 ENH-ST-002 PO Optional on Shipment Upload (Phases 43-47) — PLANNING

- [x] **Phase 43: Schema Foundation** — Nullable `po_number`, `raw_po_reference`, `shipment_po_link_status` enum + `po_link_status` column, idempotent backfill, trigger NULL guard, typegen (completed 2026-05-01)
- [ ] **Phase 44: Upload Parser + Notification Service** — Three-branch parser (matched/unmatched/no_po), test-first discipline, aggregated notification service
- [ ] **Phase 45: Confirm Loop + UI Pills** — Confirm branches for unmatched/no_po rows, `po-link-status-pill` component, projection updates on list and detail
- [ ] **Phase 46: Mapping / Resolution View** — `/shipments/unmatched-pos` route, PO typeahead assignment, RLS-gated server action, nav registration
- [ ] **Phase 47: Auto-Link Validation + UAT + Deploy** — End-to-end Path A auto-link smoke test, 5 local UAT scenarios, Dev → QA → Prod migration push, milestone close

### v1.13 Invoice Hardening (Phases 48-50) — PLANNING

- [x] **Phase 48: Invoice Upload Prod/QA Diagnosis + Fix** — Root cause: Supabase edge function secrets not configured on QA/Prod projects. Resolved via ops (secrets set on both environments); no code change required. Invoice processing now working in all three environments (2026-05-15).
- [ ] **Phase 49: Email Ingestion Domain — Env-Specific Subdomains** — Replace ~25 hardcoded `trizel.ai` references with a single `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` env var. Per-env values: `dev.trizel.ai` (dev), `qa.trizel.ai` (qa), `trizel.ai` (prod). Coordinate DNS + Resend/SendGrid inbound routing config per environment. Update `.env.*`, sender services, UI display strings, audit fixtures.
- [x] **Phase 50: Editable Invoice Detail Fields** — Full editability of every AI-extracted field on the invoice detail page (header, line items, charges, tax breakdown, voyage details). Append-only audit trail per field (who, when, before, after) and a `user_corrected` flag for future OCR-accuracy measurement. Touches existing `apps/web/app/home/[account]/invoices/[id]/edit/page.tsx`. (completed 2026-05-21)

## Phase Details

### Phase 31: Scanner-Proof Password Recovery
**Goal**: Users can reliably reset their password from an emailed link even when corporate email scanners pre-fetch the URL, while every other auth flow (invite, magic link, email confirmation) continues to work unchanged.
**Depends on**: Phase 30 (nothing functionally; this is a standalone bug-fix milestone)
**Requirements**: AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTH-05
**Success Criteria** (what must be TRUE):
  1. A user clicking a password recovery email link lands on the password reset page in one hop — no extra clicks, no intermediate confirmation screen, no error — even if their corporate mail scanner has already pre-fetched the link.
  2. A corporate email scanner pre-fetching the recovery link is harmless: the scanner hits the new server route, which mints a fresh token and redirects, leaving the original recovery token available for the real user.
  3. The password recovery email in Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Prod (`kobqncidlxkzzsukdpzp`) points at `/auth/reset-password-accept` — verified by inspecting the template in each Supabase Auth dashboard and by clicking a real recovery email in each environment.
  4. A user with a genuinely expired or invalid recovery token sees a clear, user-facing error on `/auth/verify-email` — no 500, no blank screen, no silent failure.
  5. Invite acceptance, magic-link sign-in, and email-confirmation flows continue to work end-to-end with no regressions — verified by exercising each flow after the change ships.
**Plans**: 3 plans (all Wave 1 — parallel)

Plans:
- [x] 31-01-PLAN.md — New `/auth/reset-password-accept` server route (mirrors `/join/accept` pattern verbatim; mints fresh recovery token and redirects to `/auth/verify-email`)
- [x] 31-02-PLAN.md — Update local `reset-password.html` email template HREF to point at new route with `&email={{ .Email }}`
- [x] 31-03-PLAN.md — Create `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` runbook with per-env (Dev/QA/Prod) smoke checklists and deployment-order rule

### Phase 32: Super Admin Delete User FK Migration (TRZ-7)
**Goal**: A Super Admin can hard-delete an `auth.users` row in Production without hitting a `foreign_key_violation` (SQLSTATE 23503) from dependent rows in domain tables. Each FK column referencing `auth.users(id)` has an explicit, intentional `ON DELETE` policy (CASCADE or SET NULL) that matches data-retention requirements, and the migration is safe to run on Dev → QA → Prod.
**Depends on**: Phase 31 (no functional dependency; sequential milestone)
**Branch**: `fix/trz7-delete-user-fk` (service-layer error surfacing already landed on this branch in commit 98008cb6)
**Source Debug Artifact**: `.planning/debug/super-admin-delete-user-fails.md`
**Requirements**: USR-01, USR-02, USR-03, USR-04, USR-05
**Success Criteria** (what must be TRUE):
  1. A Super Admin deleting a real production user (who has dependent rows across invoice_audit_trail, rate_card_comments, shipment_documents, accounts.created_by/updated_by, and the full set of `auth.users` references enumerated in the debug artifact) succeeds without a Postgres foreign-key-violation error.
  2. Every column in `public.*` that references `auth.users(id)` has an explicit `ON DELETE` action (CASCADE or SET NULL) — verified by a query against `information_schema.referential_constraints` / `pg_constraint` showing no remaining `NO ACTION` / `RESTRICT` actions pointing at `auth.users`.
  3. NOT NULL columns referencing `auth.users(id)` that cannot become NULL (e.g. `shipment_documents.uploaded_by` is auditing which user uploaded) are either (a) handled by CASCADE of the owning row, or (b) made nullable + SET NULL, per an explicit per-column decision recorded in the plan's `<decisions>` block.
  4. PgTAP tests in `apps/web/supabase/tests/` exercise: (a) delete succeeds for a user with dependent rows in each class of referencing table, (b) SET NULL columns are actually nulled, (c) CASCADE rows are actually deleted, and the whole suite passes locally.
  5. Migration applies cleanly via `supabase db push` on Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Prod (`kobqncidlxkzzsukdpzp`) with no data loss beyond the policy-selected CASCADE deletes, and the post-migration smoke check (Super Admin deletes a test user) passes in each environment.
**Plans**: 1 plan (11 tasks across 4 waves — Wave 0 discovery/baseline, Wave 1 migration authoring, Wave 2 local apply+test+typegen+commit, Wave 3 Dev→QA→Prod deploy)

Plans:
- [ ] 32-01-PLAN.md — Super Admin Delete User FK Migration: pg_constraint discovery, per-column ALTER blocks (SET NULL on audit/metadata FKs, DROP NOT NULL on 5 columns), D-07 assertion, PgTAP coverage, schema-snapshot sync (12 files), typegen, and sequential Dev/QA/Prod deploy with admin-UI smoke per env.

<!-- v1.10 (Phases 33-41) phase details archived to .planning/milestones/v1.10-ROADMAP.md on 2026-04-27 -->

### Phase 42: Shipment Upload — PO Optional with Deferred Auto-Linking
**Goal**: A shipment uploaded via the shipments CSV is accepted regardless of whether its `PO Number` cell matches an existing PO in the system. The user-typed PO reference is preserved verbatim on a `po_shipment_links` row; the link's `po_id` is populated immediately if a matching PO already exists in the same account, otherwise the row sits with `po_id = NULL` and is auto-resolved by a database trigger when the matching PO is later inserted (or its `po_number` is corrected). All matching is account-scoped and case/whitespace-insensitive. Cross-tenant linking is impossible.
**Depends on**: Phase 32 (no functional dependency; sequential milestone)
**Source Exploration**: `.planning/notes/po-shipment-deferred-linking-design.md`
**Related**: TRZ-49 (M:M PO↔Shipment confirmed), TRZ-72 (`po_shipment_links` trigger reset to `set_created_by` only — clean ground for new trigger)
**Requirements**: TBD (to be authored in `/gsd-spec-phase`)
**Success Criteria** (what must be TRUE):
  1. A shipment row whose `PO Number` cell does not match any existing PO in the same account is **accepted** (not rejected) — verified by uploading a CSV with non-matching PO refs and seeing the shipments land in the system with a `po_shipment_links` row of shape `(shipment_id, po_id=NULL, raw_po_reference='<user-typed-value>')`.
  2. A shipment row whose `PO Number` cell matches an existing PO in the same account (account-scoped, normalized via `UPPER(TRIM(x))`) is linked at upload time — `po_shipment_links.po_id` is populated and `raw_po_reference` is also stored for audit.
  3. When a PO is later inserted into account X, all `po_shipment_links` rows where `shipment.account_id = X` AND `UPPER(TRIM(raw_po_reference)) = UPPER(TRIM(NEW.po_number))` are updated to set `po_id = NEW.id`. The trigger fires on INSERT **and** UPDATE OF `po_number` so dangling refs catch up if a PO number is corrected later. `raw_po_reference` is preserved on resolution.
  4. The matching trigger never links a `po_shipment_links` row to a PO in a different account, even if a duplicate `po_number` exists across tenants — verified by inserting a PO with a number matching an unmatched `raw_po_reference` in a different account and confirming no link is created.
  5. Re-uploading the same shipment CSV does **not** create duplicate unmatched link rows — enforced by a partial unique index `(shipment_id, normalize(raw_po_reference)) WHERE po_id IS NULL` on `po_shipment_links`.
  6. Shipments with at least one unmatched `po_shipment_links` row (`po_id IS NULL`) display an amber "Unmatched PO" pill in the shipments list. The shipments list supports an "Unmatched PO" filter that returns exactly those shipments. The pill disappears automatically (no manual action) once all the shipment's link rows have non-NULL `po_id`.
  7. `po_shipment_links.created_by` semantics: **system** when the row's `po_id` is set by the PO-save trigger; **PO uploader's user ID** when set by the trigger firing during a user-initiated PO save; **shipment uploader's user ID** when set eagerly at shipment upload time.
  8. Migration applies cleanly via `supabase db push` on Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Prod (`kobqncidlxkzzsukdpzp`) — including drop-NOT-NULL on `po_shipment_links.po_id`, addition of `raw_po_reference TEXT`, the partial unique index, and the PO-side INSERT/UPDATE-OF-po_number trigger. No data loss; no backfill required (current system hard-rejects, so no stale rows exist to migrate).
  9. The CSV format is unchanged — single `PO Number` column, one row per shipment. No user-facing format change beyond the rejection-becomes-acceptance behavior.
**Plans**: 3 plans (Wave 1: 42-01 DB layer; Wave 2: 42-02 app layer; Wave 3: 42-03 visual UI gap closure)

Plans:
- [x] 42-01-PLAN.md — Schema 78 trigger + normalize helper + additive RLS clause + idempotent migration with backfill + PgTAP tests + REQUIREMENTS.md SHIP-01..09
- [x] 42-02-PLAN.md — `upload-actions.ts` UPSERT pipeline (create branch, ambiguous-match error, batched PO lookup, eager-link UPSERT with graceful degrade); `upload-template-page.tsx` create-row UI + 5-cell summary + payload reshape; vitest AC-01..08, AC-12
- [ ] 42-03-PLAN.md — Visual UI gap closure (gaps 5a-5d from UAT 2026-04-30): replace inline summary divs with 4 StatCard grid; single Badge per row status + dedicated PO Link column; label-mapped Changes column for create rows; sticky bottom action bar — all in upload-template-page.tsx, no server-action change

**Status**: Code complete 2026-04-29. 16/20 must-haves verified programmatically. 5 deploy-time / visual UAT items in `42-HUMAN-UAT.md` pending: QA + Prod `db push`, schema-diff lockstep, per-env trigger/RLS audit, idempotency re-push, visual UI render check.

**Goal re-anchored by SPEC.md**: original framing called for `raw_po_reference` column on `po_shipment_links`; SPEC re-anchored on the existing `shipments.po_number` column serving the verbatim-user-reference role. User-visible outcome (uploads no longer fail with "PO not found") is delivered via the M:N junction trigger + eager-link path.

---

### Phase 43: Schema Foundation
**Goal**: The database schema reflects the two new unresolved states — `'unmatched'` and `'no_po'` — so every downstream layer (parser, UI, trigger extension) can compile against real generated types.
**Depends on**: Phase 42 infrastructure is already deployed to all three environments (po_shipment_links, kit.normalize_po_number, trg_purchase_orders_auto_link_shipments).
**Requirements**: POOPT-SCHEMA-01, POOPT-SCHEMA-02, POOPT-SCHEMA-03, POOPT-PARSE-05
**Success Criteria** (what must be TRUE):
  1. `shipments.po_number` accepts NULL — inserting a shipment row without a PO number succeeds in the local DB without a constraint violation.
  2. `shipments.raw_po_reference` column exists; a raw LSP-submitted value like `'LOV-999'` can be stored and retrieved verbatim (not normalized or trimmed).
  3. The `shipment_po_link_status` Postgres enum (values: `matched`, `unmatched`, `no_po`) and corresponding `po_link_status` column exist on `shipments`; all pre-existing rows where `po_number IS NOT NULL` are backfilled to `'matched'`; rows where `po_number IS NULL` are backfilled to `'no_po'`. The new enum is distinct from the existing `po_status` enum on `purchase_orders`.
  4. `pnpm supabase:web:typegen` completes without error and `Tables<'shipments'>` exposes `po_link_status` and `raw_po_reference` in the generated types file.
  5. The Phase 42 trigger function body (`kit.trg_purchase_orders_auto_link_shipments`) contains an explicit `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;` guard at the top; running the trigger on a NULL-`po_number` upload event is confirmed as a no-op in local psql.
**Plans**: 4 plans
  - [x] 43-01-schema-files-PLAN.md — Update schema source-of-truth files (63 nullable po_number, 79 new enum + columns, 78 trigger NULL guard)
  - [x] 43-02-migration-PLAN.md — Hand-write Phase 43 migration mirroring schema files (idempotent DDL, RAISE NOTICEs, CREATE OR REPLACE trigger function)
  - [x] 43-03-pgtap-tests-PLAN.md — Author PgTAP regression suite covering all 5 success criteria (~10 assertions)
  - [x] 43-04-push-and-typegen-PLAN.md — User runs db push + pgtap + typegen; verify Tables<'shipments'> exposes new columns; commit phase artifacts
**UI hint**: no
**Status**: COMPLETE 2026-05-01. Migration `20260501222038_phase43_po_optional_schema.sql` applied locally; PgTAP suite 11/11 green; types regenerated and committed (3d55ac40); POOPT-SCHEMA-01/02/03 + POOPT-PARSE-05 marked complete. `supabase db diff` skipped — pre-existing shadow-DB ordering bug (`has_permission` undefined at 03-accounts.sql parse time) is unrelated to Phase 43 and present on develop. Schema-file lockstep proven by construction (PgTAP green + hand-authored migration mirrors schemas 63/78/79).

### Phase 44: Upload Parser + Notification Service
**Goal**: The shipment CSV upload parser never rejects or silently drops a row due to PO state; a separate aggregated notification service is ready to emit exactly one in-app + one email notification per upload batch.
**Depends on**: Phase 43 (generated types must expose nullable `po_number`, `po_link_status`, and `raw_po_reference` before TypeScript can compile the new parser branches)
**Requirements**: POOPT-PARSE-01, POOPT-PARSE-02, POOPT-PARSE-03, POOPT-PARSE-04, POOPT-NOTIFY-01, POOPT-NOTIFY-02, POOPT-NOTIFY-03
**Success Criteria** (what must be TRUE):
  1. `pnpm --filter web test upload-actions` shows the original 9/9 baseline tests green; at least 2 new tests covering the `'no_po'` branch and at least 2 covering the `'unmatched'` branch are also green — all added in the same commit as the parser change.
  2. Uploading a CSV row with a blank PO field produces a parsed row with `status = 'no_po'` and `rawPoReference = null`; the row is never classified as `'error'` or silently omitted from the result.
  3. Uploading a CSV row with `PO Number = 'LOV-UNKNOWN'` (not present in `purchase_orders`) produces a parsed row with `status = 'unmatched'` and `rawPoReference = 'LOV-UNKNOWN'`; the row is never classified as `'error'`.
  4. `ParseResult.summary` returned from the parser contains `unmatchedCount` and `noPoCount` fields alongside the existing `matchedCount` and `errorCount`.
  5. `upload-notification.service.ts` exists; when called with `{ unmatchedCount: 3, noPoCount: 1 }` after a batch, it inserts exactly one `notifications` row (in-app, `channel = 'in_app'`, `type = 'warning'`) and attempts exactly one email send — never one notification per row; a mailer failure is caught and logged as a warning (non-fatal — the shipment import is not rolled back).
**Plans**: 5 plans
  - [ ] 44-01-PLAN.md — Extend ParsedRow/ParseResult types + no_po inline branch (replaces blank-PO error early-return) with Vitest coverage
  - [ ] 44-02-PLAN.md — Extend Phase 42 batched purchase_orders lookup to reclassify orphaned creates as 'unmatched' with verbatim rawPoReference; Vitest coverage
  - [ ] 44-03-PLAN.md — Batched (account_id, shipment_number) shipments lookup for no_po/unmatched dedup (D-06/D-07); Vitest coverage of update path
  - [ ] 44-04-PLAN.md — New upload-notification.service.ts (factory + notifyUploadOutcome, BCC envelope, warn-on-mailer-failure) + Vitest unit tests
  - [ ] 44-05-PLAN.md — Wire notifyUploadOutcome into confirmTemplateImport (D-19 confirmed: same file at upload-actions.ts:641); widen ConfirmImportSchema; light integration test
**UI hint**: no


### Phase 45: Confirm Loop + UI Pills
**Goal**: Confirmed uploads correctly persist Unmatched and No PO rows to the database with the right `po_link_status` and `raw_po_reference` values, and amber/grey pills render correctly on Shipment List and Shipment Detail.
**Depends on**: Phase 44 (parser `status` union types and notification service must exist before the confirm loop can branch on them; pill component depends on `po_link_status` and `raw_po_reference` being in the select projection, which requires Phase 43 types)
**Requirements**: POOPT-PILL-01, POOPT-PILL-02, POOPT-PILL-03, POOPT-PILL-04, POOPT-PILL-05
**Success Criteria** (what must be TRUE):
  1. After confirming an upload that contains a blank-PO row, the corresponding shipment in the DB has `po_link_status = 'no_po'` and `po_number IS NULL`; a grey `No PO` pill renders in the PO column on the Shipment List for that row.
  2. After confirming an upload that contains `PO Number = 'LOV-999'` (not in system), the shipment has `po_link_status = 'unmatched'`, `po_number IS NULL`, and `raw_po_reference = 'LOV-999'`; an amber `Unmatched` pill renders in the PO column on the Shipment List.
  3. Grey `No PO` and amber `Unmatched` pills also render correctly on the Shipment Detail page for the respective rows (not only on the list).
  4. The raw PO reference (`raw_po_reference`) is displayed visibly alongside the amber `Unmatched` pill on both Shipment List and Shipment Detail, so the operator can see what the forwarder originally submitted without navigating elsewhere.
  5. Happy-path rows (PO found and matched at upload time) continue to display the `po_number` as plain text — no regression on existing Shipment List rendering; `po_link_status = 'matched'` rows are indistinguishable from pre-v1.12 rows.
**Plans**: 3 plans
  - [ ] 45-01-pill-component-PLAN.md — New `PoLinkStatusPill` presentational component (`@kit/ui` Badge wrapper) + Vitest + RTL tests covering all four render branches
  - [ ] 45-02-confirm-loop-persistence-PLAN.md — Extend `confirmTemplateImport` with insert/update branch for `status='no_po'|'unmatched'` (D-04/D-05/D-06) + 5 new Vitest cases (D-18) covering payload assertions and matched-row regression
  - [ ] 45-03-projection-and-render-PLAN.md — Widen `ShipmentListItem` interface + list-query projection (D-15/D-16); wire pill into shipment-table cell (D-10), detail page title fallback (D-12), and detail header card (D-13)
**UI hint**: yes

### Phase 46: Mapping / Resolution View
**Goal**: A Lovisa admin can navigate to a dedicated page that lists all unresolved shipments, assign the correct PO via typeahead search, and confirm the mapping so the pill is removed and the shipment is fully linked to its PO.
**Depends on**: Phase 43 (schema + types), Phase 45 (pills exist so UAT can verify a pill disappears post-resolution; confirm action pattern mirrors Phase 45 confirm loop)
**Requirements**: POOPT-MAP-01, POOPT-MAP-02, POOPT-MAP-03, POOPT-MAP-04, POOPT-MAP-05
**Success Criteria** (what must be TRUE):
  1. Navigating to `/home/[account]/shipments/unmatched-pos` renders a list of all shipments where `po_link_status IN ('unmatched', 'no_po')`; the page is reachable via an "Unmatched POs" nav item under Shipments (Lovisa/shipper account only — not rendered for LSP accounts).
  2. For Unmatched rows, the raw LSP-submitted reference (`raw_po_reference`) is visible in the table row alongside shipment identifiers (shipment number, ETA, status), so the admin knows what the forwarder provided.
  3. An admin can type in a PO number typeahead combobox, select a PO from the `purchase_orders` table for the same account, click Confirm — the shipment's `po_number`, `po_link_status = 'matched'`, and a `po_shipment_links` junction row are all updated atomically in the `resolvePoMapping` server action.
  4. After confirming a mapping, the resolved shipment no longer appears in the unmatched-pos list on the next render, and the pill is absent on the Shipment List for that shipment.
  5. Calling the `resolvePoMapping` server action from a user who lacks `shipments.manage` (and `purchase_orders.manage`) permission returns an authorization error without modifying any shipment or junction data.
**Plans**: 7 plans
  - [x] 46-01-PLAN.md — Schema source-of-truth + migration for `public.resolve_po_mapping` SECURITY DEFINER function
  - [ ] 46-02-PLAN.md — User-run db push + typegen so RPC is type-safe downstream
  - [ ] 46-03-PLAN.md — `resolvePoMapping` server action wrapper + Vitest (3 cases)
  - [ ] 46-04-PLAN.md — `/unmatched-pos` page + `UnmatchedPosTable` client component + Vitest (4 cases)
  - [ ] 46-05-PLAN.md — Add `mappingMode?: boolean` prop to `PoAutocompleteCombobox` + Vitest (2 cases)
  - [ ] 46-06-PLAN.md — Add shipper-only "Unmatched POs" nav entry to `team-account-navigation-enhanced.config.tsx`
  - [ ] 46-07-PLAN.md — PgTAP regression suite for `resolve_po_mapping` (auth, happy, idempotent, no_po, already-matched, cross-account)
**UI hint**: yes

### Phase 47: Auto-Link Validation + UAT + Deploy
**Goal**: The Path A auto-link trigger is verified end-to-end with real Unmatched rows, all 5 local UAT scenarios pass, Path B is explicitly closed as deferred to v1.13, and the migration is applied cleanly to Dev, QA, and Prod.
**Depends on**: Phases 43–46 complete (auto-link UAT requires Unmatched rows to exist in the DB via the parser, and the mapping view to exist so the observer can confirm rows disappear after auto-link resolves them)
**Requirements**: POOPT-AUTOLINK-01, POOPT-AUTOLINK-02, POOPT-AUTOLINK-03, POOPT-AUTOLINK-04, POOPT-AUTOLINK-05, POOPT-DEPLOY-01, POOPT-DEPLOY-02, POOPT-DEPLOY-03, POOPT-DEPLOY-04, POOPT-DEPLOY-05, POOPT-DEPLOY-06, POOPT-DEPLOY-07, POOPT-DEPLOY-08, POOPT-DEPLOY-09
**Success Criteria** (what must be TRUE):
  1. Upload a CSV row with `PO Number = 'LOV-XTEST'` (not in system) → amber pill appears; then upload a PO batch containing `po_number = 'LOV-XTEST'` → the shipment's `po_link_status` flips to `'matched'`, the amber pill disappears without any manual action, and a `po_shipment_links` row exists for the pair. Auto-link is triggered via the existing Phase 42 trigger (`trg_purchase_orders_auto_link_shipments`) extended with the Path A clause — no separate trigger or explicit application-layer call.
  2. Path A confident-single-match guard: uploading a PO whose `po_number` matches an Unmatched shipment's `raw_po_reference` resolves that shipment; ambiguous cases (two Unmatched shipments both pointing at `'LOV-XTEST'`, then a new PO with `po_number = 'LOV-XTEST'` is uploaded) — both rows auto-link since both refer to the same PO and the join is by `raw_po_reference = NEW.po_number` (not ambiguous). The guard protects against a single `raw_po_reference` matching multiple POs, not the reverse.
  3. All 5 local UAT scenarios pass: (a) valid-PO happy path — shipment matched, no pill; (b) unmatched PO — amber pill visible on list and detail, raw reference shown; (c) blank PO — grey pill visible on list and detail; (d) mapping view — admin assigns PO, pill removed, status becomes `matched`; (e) upload new PO batch containing the Unmatched reference — auto-link fires, pill cleared without manual action.
  4. Path B (auto-link `no_po` rows via Container Number / HBL Number) is confirmed as deferred to v1.13: the plan documents that `purchase_orders` does not carry `container_number` or `shipment_number` fields; `no_po` rows are resolvable via the manual mapping view in v1.12. This is explicitly recorded — not left as a TODO.
  5. Migration applies cleanly to Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Prod (`kobqncidlxkzzsukdpzp`) with `supabase db diff` returning a no-op after each push; Nagi UAT passes on QA; `/gsd-verify-work 43` passes and the milestone is closed via `/gsd-complete-milestone v1.12`.
**Plans**: 8 plans
  - [ ] 47-01-PLAN.md — Phase 46 precondition gate + REQUIREMENTS.md POOPT-AUTOLINK-01 rewrite (D-01) + Path B v1.13 deferral note (D-20)
  - [ ] 47-02-PLAN.md — Schema source-of-truth files: NEW kit.apply_po_mapping (schema 81), refactored resolve_po_mapping (schema 80), trigger Path A FOR loop (schema 78)
  - [ ] 47-03-PLAN.md — Hand-written idempotent migration mirroring all three schema-file changes (CREATE OR REPLACE + RAISE NOTICEs)
  - [ ] 47-04-PLAN.md — PgTAP regression suite phase47-path-a-auto-link.sql (16 assertions across 8 scenarios; covers D-12 #1–7 + D-08 race + RESEARCH §6 + §12)
  - [ ] 47-05-PLAN.md — 47-UAT.md 5-scenario checklist + fixtures/47-uat-seed.sql idempotent seed
  - [ ] 47-06-PLAN.md — Dev gate: db push + PgTAP + db diff + typegen + Phase 46 vitest smoke + 5 UAT scenarios
  - [ ] 47-07-PLAN.md — QA gate: db push + db diff + Nagi UAT 5/5
  - [ ] 47-08-PLAN.md — Prod gate: db push + db diff + /gsd-verify-work 43..47 sequentially + /gsd-complete-milestone v1.12
**UI hint**: no

### Phase 48: Invoice Upload Prod/QA Diagnosis + Fix
**Goal**: Invoice upload (UI + email ingestion) works in Dev, QA, and Prod environments with the same code path.
**Status**: ✅ Closed via ops fix (2026-05-15) — Supabase edge function secrets were not configured on QA and Prod projects. Resolved by setting secrets on both environments. No code change required.
**Depends on**: Phase 47 (none functionally)
**Requirements**: N/A (operational fix)
**UI hint**: no

### Phase 49: Email Ingestion Domain — Env-Specific Subdomains
**Goal**: Inbound invoice and shipment email addresses resolve to environment-specific subdomains (`dev.trizel.ai` for Dev, `qa.trizel.ai` for QA, `trizel.ai` for Prod) instead of a single hardcoded `trizel.ai` literal scattered across ~25 files. Email ingestion continues to work for all three environments via the right Resend/SendGrid inbound route.
**Depends on**: Phase 48 (invoice processing must work end-to-end before changing the domain it ingests from)
**Requirements**: EMDOMAIN-01, EMDOMAIN-02, EMDOMAIN-03, EMDOMAIN-04, EMDOMAIN-05, EMDOMAIN-06
**Success Criteria**:
  1. One env var (`NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`) drives every user-visible mailbox string (e.g., the `invoices+{slug}@...` placeholder on the upload UI and the `shipment+{slug}@...` placeholder on the shipment dashboard).
  2. All server-side `EMAIL_SENDER` / `EMAIL_FROM` defaults read from env, with literal `trizel.ai` removed from source code (test fixtures may keep literals).
  3. DNS records (MX, TXT) and Resend/SendGrid inbound routes configured for `dev.trizel.ai` and `qa.trizel.ai` — Prod stays at `trizel.ai`. Ops runbook captured in `49-DEPLOY.md`.
  4. Existing `process-incoming-emails` edge function dispatches based on `to` field, regardless of subdomain.
**Plans**: 8 plans (7 original + 1 inserted follow-up 49-08 after Resend webhook-fan-out discovery)
  - [x] 49-01-PLAN.md — Env files (8 existing + 1 new .env.qa) + turbo.json globalEnv + REQUIREMENTS.md EMDOMAIN-NN mint
  - [x] 49-02-PLAN.md — Shared lib/env/email-domain.ts Zod module + vitest.config + test/setup defaults
  - [x] 49-03-PLAN.md — Client placeholder components refactor + 2 vitest regression-guard tests
  - [x] 49-04-PLAN.md — Server-side sender hardening (9 files, 14 line-targets — incl. 3 NEW grep-surfaced files)
  - [ ] 49-05-PLAN.md — DNS + Resend inbound routes + Vercel env-vars per env (ops; manual) — mailbox pivoted to `mail.dev.trizel.ai` / `mail.qa.trizel.ai` due to CNAME conflict (2026-05-24)
  - [x] 49-06-PLAN.md — 49-DEPLOY.md ops runbook (DNS, Resend, Vercel, UAT, Rollback)
  - [ ] 49-07-PLAN.md — Manual UAT per env (invoice + shipment ingest round-trip) → 49-UAT.md
  - [x] 49-08-PLAN.md — Env-isolation gate in `/api/email/ingest` (filters by `EMAIL_INGEST_DOMAIN`) — closes cross-env contamination via Resend's account-wide webhook fan-out (inserted 2026-05-24)
**UI hint**: yes (mailbox display strings)


### Phase 50: Editable Invoice Detail Fields
**Goal**: Every AI-extracted field on the invoice detail page is editable inline so users can correct OCR errors directly in context. Edits are gated by invoice status (`approved` / `paid` / `disputed` / `processing` are read-only), audited via the existing `invoice_audit_trail` table (with a new `is_user_correction` column), re-run validation synchronously on save, and conditionally re-match the rate card when `vendor_name` changes. A "corrected" badge appears on fields the user has changed.
**Depends on**: Phase 48 closed (invoice processing must work before correcting fields is meaningful)
**Requirements**: EDIT-01, EDIT-02, EDIT-03, EDIT-04, EDIT-05, EDIT-06, EDIT-07, EDIT-08, EDIT-09
**Success Criteria**:
  1. Every section on `/home/[account]/invoices/[id]` has a ✏️ edit button that enters per-section edit mode with Save/Cancel. **The 8 actually-existing sections are**: (1) header card (invoice #, date, due date, vendor, total, currency), (2) extracted line items (delivers the "charges" intent for line-items-table invoices), (3) tax summary, (4) voyage details, (5) container details grid, (6) exchange-rate summary, (7) route timeline, (8) multi-currency line items (delivers the "charges" intent for multi-currency-line-items invoices). Note: no separate `charges-card.tsx` component exists; the original "charges" wording in the phase scope was conflated with line items / multi-currency line items. The currency-info-card is wrapped in the same wrapper as the header (shares `updateInvoiceHeaderAction`).
  2. Invoices in `approved`, `paid`, `disputed`, or `processing` state cannot be edited — buttons disabled, server action returns 403.
  3. Line items support full CRUD (add / delete / edit).
  4. Each save writes one row per changed field to `invoice_audit_trail` with `is_user_correction = true`; existing system-driven writes (validation, approval) keep `is_user_correction = false`.
  5. Validation rules re-run synchronously in the same save transaction; user sees fresh validation state on return to read mode.
  6. Rate-card matching re-runs only if `vendor_name` changed in the save payload.
  7. Fields with any user-correction history show a small pencil/badge icon next to the value on the detail page; hover reveals `corrected by {user} on {date}`.
  8. Existing `/edit/page.tsx` separate page is removed; the legacy `PUT /api/invoices/[id]` route handler is replaced by an `enhanceAction` server action.
  9. `invoices.process` permission gates the edit action — no new `app_permissions` enum value.
**Plans**: 18 plans (10 original + 4 gap-closure from UAT 2026-05-19 shared in Wave 7 + 4 follow-up plans 50-15..50-18 covering rate-validation read-only restoration, JSONB-alias normalizer, multi-currency CRUD key alignment, and the 'extracted' status state-machine)

Plans (revised wave order — 50-09 db push moved to Wave 2 per checker W-01):
- [x] 50-01-PLAN.md — [Wave 1] Schema migration: is_user_correction column on invoice_audit_trail (both schema files) + idempotent additive migration + PgTAP smoke test (W-05)
- [x] 50-02-PLAN.md — [Wave 1] Status-gating helper + audit-trail helpers (diff, write, read) + CorrectedFieldsRecord serializer (W-03) + 9 unit tests
- [x] 50-09-PLAN.md — [Wave 2 — BLOCKING GATE] User-run supabase db push + typegen + PgTAP smoke test + verify tsc/Wave-1 tests green (autonomous: false). MOVED from Wave 5 to Wave 2 to eliminate the tsc-breakage window.
- [x] 50-03-PLAN.md — [Wave 3] 8 enhanceAction server actions (explicit, NOT generic factory per B-03) + Zod schemas (currencyCode resolved server-side per W-02) + 14 unit tests
- [x] 50-04-PLAN.md — [Wave 3] Conditional rate-card rematch (forceRematch on retryVendorMatchingAction; wired into updateInvoiceHeaderAction) + 7 tests
- [x] 50-05-PLAN.md — [Wave 4] EditableSectionWrapper + CorrectedFieldBadge + invoices i18n namespace + 16+ i18n keys (W-07) + 15 unit tests
- [x] 50-06-PLAN.md — [Wave 5] Wire header + extracted line items (add/delete/edit) + plumb correctedFields server→client + B-02 prop plumbing to ExtractedLineItems + W-06 _isNew strip contract
- [x] 50-07-PLAN.md — [Wave 5] Wrap remaining 7 sections (currency-info-card → updateInvoiceHeaderAction per W-04; rest per their dedicated actions) — 8 tasks, one per section + prop plumbing
- [x] 50-08-PLAN.md — [Wave 5] Delete legacy /edit page + remove PUT export from /api/invoices/[invoiceId]/route.ts + scrub nav links (depends on 50-07 per I-02)
- [x] 50-10-PLAN.md — [Wave 6] Integration tests: 10 server-flow tests + 9 UI flow tests, each annotated with // REQ: EDIT-XX (B-04); final suite >= 50 tests
- [x] 50-11-PLAN.md — [Wave 7 gap-closure] Fix EditableSectionWrapper layout — dedicated action row replaces absolute-positioned overlay; closes UAT Gaps A (Test 2) + B (Test 3)
- [x] 50-12-PLAN.md — [Wave 7 gap-closure] Fix CorrectedFieldBadge tooltip anchor — wrap Pencil in `<span>` host element + add TooltipPrimitive.Portal defense-in-depth; closes UAT Gap E (Test 9)
- [x] 50-13-PLAN.md — [Wave 7 gap-closure — PHASE 50 REGRESSION] Fix line-items JSONB dual-write + id contract — updateInvoiceLineItemsAction now syncs extracted_data; CurrencyLineItem gains `id`; description fallback when id absent; closes UAT Gap D (Test 5)
- [x] 50-14-PLAN.md — [Wave 7 gap-closure — PRE-EXISTING, INCLUDED per user] Multi-currency FX enrichment — extend calculateGrandTotal FX-aware + new enrichFxLineItems server helper that reuses ExchangeRateService 4-tier lookup; closes UAT Gap C (Test 4)
- [x] 50-15-PLAN.md — [Wave 8 follow-up] Restore rerunValidationSafe body + make rate-validation service read-only post-edit; revert 4 inverted Plan 50-15 test markers
- [x] 50-16-PLAN.md — [Wave 9 follow-up] Read-boundary normalizer (Option A) mapping legacy unit_rate/currency JSONB aliases to canonical rate/currency_code at read time
- [x] 50-17-PLAN.md — [Wave 10 follow-up] Single-write multi-currency CRUD JSONB key alignment — write to extracted_data.line_items (canonical), retire zombie multi_currency_line_items key
- [x] 50-18-PLAN.md — [Wave 11 follow-up] 'extracted' invoice_status enum + revised EDITABLE/TERMINAL split (validated now terminal) + cron promotion with .eq('status','extracted') race-guard + edge fn writes (process-invoice + process-incoming-emails) + UI pill/filter/i18n
**UI hint**: yes

---

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1-5 | v1.0 | 16/16 | Complete | 2026-03-06 |
| 6-7 | v1.1 | 3/3 | Complete | 2026-03-04 |
| 8-13 | v1.2 | 12/12 | Complete | 2026-03-08 |
| 14-19 | v1.3 | 11/11 | Complete | 2026-03-11 |
| 20-23 | v1.5 | 4/4 | Complete | 2026-03-27 |
| 24-29 | v1.6 | 11/11 | Complete | 2026-03-30 |
| 30 | v1.7 | 2/2 | Complete | 2026-04-12 |
| 31 | v1.8 | 3/3 | Complete | 2026-04-17 |
| 32 | v1.9 | 0/1 | Planning | — |
| 33-41 | v1.10 | 19/20 | Complete | 2026-04-26 |
| 42 | v1.11 | 2/2 | Code complete; UAT pending | 2026-04-29 |
| 43 | v1.12 | 4/4 | Complete | 2026-05-01 |
| 44 | v1.12 | 0/? | Not started | — |
| 45 | v1.12 | 0/? | Not started | — |
| 46 | v1.12 | 1/7 | In progress | 46-01 done (schema + migration); 46-02 next (db push + typegen — user-run) |
| 47 | v1.12 | 0/? | Not started | — |
| 48 | v1.13 | N/A | Resolved via ops (secrets) | 2026-05-15 |
| 49 | v1.13 | 5/7 | In Progress|  |
| 50 | v1.13 | 18/18 | Complete   | 2026-05-23 |
