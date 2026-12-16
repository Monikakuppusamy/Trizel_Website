---
milestone: v1.12
milestone_name: ENH-ST-002 PO Optional on Shipment Upload
created: 2026-05-01
notes: |
  v1.11 (Phase 42 SHIP-01..09) shipped 2026-04-29 (code complete, 5 deploy/visual
  UAT items pending in 42-HUMAN-UAT.md). v1.12 builds on Phase 42 infrastructure
  (po_shipment_links, kit.normalize_po_number, auto-link trigger). v1.9 and v1.8
  retained as in-flight milestones below.
---

# Milestone v1.13 — Email Ingestion Domain — Env-Specific Subdomains (Phase 49)

## Goal

Replace ~25 hardcoded `trizel.ai` literals scattered across server code, UI placeholders, env files, and outbound mail defaults with an env-driven domain so inbound (`invoices+{slug}@…`, `shipment+{slug}@…`) and outbound (`noreply@…`, `support@…`) addresses resolve to `dev.trizel.ai` / `qa.trizel.ai` / `trizel.ai` per environment. Coordinate Cloudflare DNS records and Resend per-subdomain inbound routes so the existing `/api/email/ingest` webhook receives mail under all three subdomains.

## Source Documents

- ROADMAP: `.planning/ROADMAP.md` §"Phase 49: Email Ingestion Domain — Env-Specific Subdomains" (lines 271-281)
- CONTEXT: `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-CONTEXT.md` (D-01..D-13 locked decisions)
- RESEARCH: `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-RESEARCH.md`
- PATTERNS: `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-PATTERNS.md`

## Requirements

### EMDOMAIN (Email Ingestion Domain)

- [x] **EMDOMAIN-01**: Inbound mailbox UI placeholder strings (`invoices+{slug}@…`, `shipment+{slug}@…`) read from `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`. Two client components affected: `apps/web/app/home/[account]/invoices/_components/invoice-upload-section.tsx:670` and `apps/web/app/home/[account]/shipments/_components/email-card-placeholder.tsx:12`. Hard-fail at module load via Zod if the env var is missing or malformed.

- [x] **EMDOMAIN-02**: Server-side outbound `from` / `reply-to` / `support` defaults validated by Zod at module load (no source-code fallback literals). 14 line-targets across 9 files: `upload-notification.service.ts:59`, `approval-email.service.ts:51`, `notification-service.ts:38`, `rate-card-approval-email.service.ts:53`, `subscription-request-actions.ts:121,150,325,334,339,623`, `partner-actions.ts:108`, `admin/accounts/create/route.ts:129`, `admin/accounts/resend-invitation/route.ts:106`, `team-accounts/[accountId]/partners/invite/route.ts:127`. (Last three NEW in scope vs CONTEXT.md punch list — surfaced by RESEARCH.md grep.)

- [x] **EMDOMAIN-03**: Env-var surface: new `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` plus per-env values in all 8 committed `.env.*` files; new `apps/web/.env.qa` created with documentation-only header (Next.js does not auto-load it); `turbo.json` `globalEnv` updated to include the new var plus 4 currently-missing email vars (`EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `NEXT_RESEND_WEBHOOK_SECRET`).

- [ ] **EMDOMAIN-04**: DNS records (MX, SPF TXT, DKIM TXT) and Resend per-subdomain inbound routes configured for `mail.dev.trizel.ai` and `mail.qa.trizel.ai` (pivoted from `dev.trizel.ai` / `qa.trizel.ai` 2026-05-24 due to CNAME conflict — those apexes already route to Vercel, see `49-DEPLOY.md` Section 1 and `project_dns_cname_mx_conflict` memory); prod stays at `trizel.ai`. Per-env Vercel env-var values entered. Pre-deploy smoke test (send to `invoices+test-route@mail.dev.trizel.ai`) confirms row lands in `incoming_emails` BEFORE any code ships. Application-layer env-isolation gate landed via **Plan 49-08** (`apps/web/app/api/email/ingest/route.ts` filters by `EMAIL_INGEST_DOMAIN` — closes cross-env contamination via Resend's account-wide webhook fan-out).

- [x] **EMDOMAIN-05**: Regression-guard vitest unit tests for the two placeholder client components (`invoice-upload-section.test.tsx`, `email-card-placeholder.test.tsx`) asserting env-var-driven rendering. Manual UAT (PDF attachment send) per environment confirms inbound webhook handles each subdomain.

- [x] **EMDOMAIN-06**: `49-DEPLOY.md` ops runbook: DNS records to add, Resend route config per env, Vercel env-var values per env, manual UAT send sequence, rollback plan.

## Out of Scope

- **Audit/comment fallback display strings** (`'system@trizel.ai'`, `'processor@trizel.ai'`, etc. in invoice-actions / audit-trail / comments / dashboard) — kept as literals per CONTEXT.md D-04 (display-only, no routing impact).
- **`.env.example` / `.env.production.example` / dev-tool example hints** — anchored on prod literally per D-05.
- **Marketing email templates** (`contact-form-email.tsx`, `contact-acknowledgment-email.tsx`) and `info@trizel.ai` — out of scope per D-06.
- **`NEXT_PUBLIC_SITE_URL`** — different concept (app URL, not email domain); not touched per D-07.
- **ESLint repo-wide rule banning `trizel.ai` literals** — rejected per D-12 (false-positive risk on intentionally-kept fixtures).

## Traceability

| REQ-ID       | Phase    | Success criterion (from ROADMAP) |
|--------------|----------|----------------------------------|
| EMDOMAIN-01  | Phase 49 | SC-1: One env var drives every user-visible mailbox string. |
| EMDOMAIN-02  | Phase 49 | SC-2: All server-side `EMAIL_SENDER` / `EMAIL_FROM` defaults read from env, literal `trizel.ai` removed from source. |
| EMDOMAIN-03  | Phase 49 | SC-1, SC-2 enabling: env-var values exist per environment. |
| EMDOMAIN-04  | Phase 49 | SC-3: DNS records and Resend inbound routes configured for `mail.dev.trizel.ai` and `mail.qa.trizel.ai`. Application-layer env-isolation gate enforced by **Plan 49-08** (filters mail by recipient domain in `/api/email/ingest`). |
| EMDOMAIN-05  | Phase 49 | SC-4 (verification): existing webhook dispatches regardless of subdomain — regression tests + manual UAT prove. |
| EMDOMAIN-06  | Phase 49 | SC-3: Ops runbook captured in `49-DEPLOY.md`. |

---

# Milestone v1.12 — ENH-ST-002 PO Optional on Shipment Upload (Phases 43–47)

## Goal

Replace the shipment-upload hard-reject for missing or unknown POs with graceful **Unmatched** and **No PO** import states. Surface unresolved rows via amber/grey pills on Shipment List + Detail, give Lovisa a mapping/resolution view to assign correct POs, fire in-app + email notifications on import, and auto-link Unmatched rows to newly-uploaded POs via `raw_po_reference` match. Builds on Phase 42 infrastructure — does NOT re-implement `po_shipment_links`, `kit.normalize_po_number`, or the auto-link trigger.

## Source Documents

- SPEC: `.planning/GSD_ENH-ST-002_PO_Optional.md` (Nagi v1.1, 19 Apr 2026, amended 01 May 2026)
- ACCEPTANCE: `ENH-ST-002_Checklist.docx` (35 items across 7 sections)
- RESEARCH: `.planning/research/SUMMARY.md` (synthesis of STACK / FEATURES / ARCHITECTURE / PITFALLS)
- Branch: `feat/v1.12-enh-st-002-po-optional` (off `develop`, pushed)
- Target deadline: Tue 5 May 2026 (MEL) / Mon 4 May 2026 (CDT)

## Requirements

### POOPT-SCHEMA (Schema)

- [x] **POOPT-SCHEMA-01**: `shipments.po_number` becomes nullable (drop `NOT NULL`); existing rows unaffected.
- [x] **POOPT-SCHEMA-02**: New `raw_po_reference TEXT` staging column on `shipments` to store the original LSP-submitted reference for Unmatched rows.
- [x] **POOPT-SCHEMA-03**: New `shipment_po_link_status` enum (`matched`, `unmatched`, `no_po`) and `po_link_status` column on `shipments` with DEFAULT `'matched'` and idempotent backfill (`'matched'` where `po_number IS NOT NULL`, otherwise `'no_po'`). Distinct from existing `purchase_orders.po_status` enum.

### POOPT-PARSE (Upload Parser)

- [ ] **POOPT-PARSE-01**: Blank `PO Number` field imports successfully as state `'no_po'`; never rejected, never silently dropped.
- [ ] **POOPT-PARSE-02**: PO Number provided but not in `purchase_orders` imports successfully as state `'unmatched'`; raw value persisted in `raw_po_reference`.
- [ ] **POOPT-PARSE-03**: Matched-PO happy path remains green — existing 9/9 Vitest baseline for `upload-actions` stays green; new tests added for `'unmatched'` and `'no_po'` branches in the same commit as the parser change.
- [ ] **POOPT-PARSE-04**: No row is ever blocked or silently dropped regardless of PO state; the upload result summary surfaces per-state counts (`matched / unmatched / no_po / error`).
- [x] **POOPT-PARSE-05**: Phase 42 trigger receives an explicit `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;` guard for clarity (NULL semantics already safe by Postgres, but the guard is required not optional).

### POOPT-PILL (UI Pills)

- [ ] **POOPT-PILL-01**: Grey `No PO` pill rendered in PO column on Shipment List for `po_link_status = 'no_po'`.
- [ ] **POOPT-PILL-02**: Grey `No PO` pill rendered on Shipment Detail for `po_link_status = 'no_po'`.
- [ ] **POOPT-PILL-03**: Amber `Unmatched` pill rendered in PO column on Shipment List for `po_link_status = 'unmatched'`.
- [ ] **POOPT-PILL-04**: Amber `Unmatched` pill rendered on Shipment Detail for `po_link_status = 'unmatched'`.
- [ ] **POOPT-PILL-05**: Raw PO reference (`raw_po_reference`) displayed alongside the Unmatched pill so Lovisa can see what the forwarder submitted.

### POOPT-MAP (Mapping / Resolution View)

- [ ] **POOPT-MAP-01**: New view at `/home/[account]/shipments/unmatched-pos` accessible from Shipments nav; lists all shipments where `po_link_status IN ('unmatched','no_po')`.
- [ ] **POOPT-MAP-02**: For Unmatched rows the raw LSP-submitted reference is visible alongside shipment context.
- [ ] **POOPT-MAP-03**: Admin can search the `purchase_orders` list (typeahead by `po_number`) and select the correct PO to assign to a shipment.
- [ ] **POOPT-MAP-04**: Confirming a mapping updates the shipment (`po_number`, `po_link_status='matched'`, clears `raw_po_reference`) and inserts the `po_shipment_links` row; pill is removed on next render.
- [ ] **POOPT-MAP-05**: Server action enforces `has_permission(auth.uid(), account_id, 'shipments.manage')` as the first line; non-permitted callers blocked.

### POOPT-NOTIFY (Notifications)

- [ ] **POOPT-NOTIFY-01**: When a confirmed upload contains ≥1 row imported as `'unmatched'`, a single aggregated in-app notification fires for the account (NOT one-per-row) via existing `@kit/notifications/api`.
- [ ] **POOPT-NOTIFY-02**: When a confirmed upload contains ≥1 row imported as `'no_po'`, a single aggregated in-app notification fires for the account.
- [ ] **POOPT-NOTIFY-03**: Email notification (non-fatal — upload still succeeds if mailer fails) sent to the Lovisa admin recipient via `@kit/mailers` with a link to the mapping view. Aggregated, not per-row.

### POOPT-AUTOLINK (Auto-Link on PO Batch Upload)

- [ ] **POOPT-AUTOLINK-01**: When a `purchase_orders` row is inserted (or its `po_number` is updated), the existing `AFTER INSERT OR UPDATE OF po_number` row-level trigger `kit.trg_purchase_orders_auto_link_shipments()` matches Unmatched shipments in the same account by `kit.normalize_po_number(raw_po_reference) = kit.normalize_po_number(NEW.po_number)` (Path A) — atomically, in-transaction, with no application-layer sweep.
- [ ] **POOPT-AUTOLINK-02**: A confident match (single, unambiguous result) auto-links the shipment: updates `po_number`, sets `po_link_status='matched'`, clears `raw_po_reference`, and inserts `po_shipment_links` (or relies on the Phase 42 trigger).
- [ ] **POOPT-AUTOLINK-03**: Multiple-candidate matches do NOT auto-link; the row stays in the mapping view for manual resolution. Auto-link never creates ambiguous or incorrect links.
- [ ] **POOPT-AUTOLINK-04**: Auto-link respects the same `account_id` join constraint as Phase 42 — no cross-tenant linking.
- [ ] **POOPT-AUTOLINK-05**: Path B (auto-link `no_po` rows by Container Number / HBL Number) — **descoped to v1.13** pending schema verification (`purchase_orders` does not currently carry container/HBL fields). REQUIREMENTS.md will track Path B as a Future Requirement; the mapping view (POOPT-MAP-*) covers manual resolution for `no_po` rows in v1.12.

### POOPT-DEPLOY (Test & Deploy)

- [ ] **POOPT-DEPLOY-01**: Local UAT — upload with valid PO (happy path); shipment matched, no pill.
- [ ] **POOPT-DEPLOY-02**: Local UAT — upload with Unmatched PO; amber pill visible on list + detail; raw reference shown.
- [ ] **POOPT-DEPLOY-03**: Local UAT — upload with blank PO; grey pill visible on list + detail.
- [ ] **POOPT-DEPLOY-04**: Local UAT — mapping view; admin assigns PO; pill removed; status `matched`.
- [ ] **POOPT-DEPLOY-05**: Local UAT — upload new PO batch containing the Unmatched reference; auto-link fires; pill cleared without manual action.
- [ ] **POOPT-DEPLOY-06**: Migration applies cleanly to Dev (`fdzlhlgcytfcmgyelgme`); `supabase db diff` post-deploy is no-op.
- [ ] **POOPT-DEPLOY-07**: Migration applies cleanly to QA (`quphjipmrzdzfdjmktsb`); Nagi UAT passes.
- [ ] **POOPT-DEPLOY-08**: Migration applies cleanly to Prod (`kobqncidlxkzzsukdpzp`); cross-environment schema lockstep verified.
- [ ] **POOPT-DEPLOY-09**: `/gsd-verify-work 43` passes; milestone closed via `/gsd-complete-milestone v1.12`.

## Future Requirements (Deferred)

- **Path B auto-link for `no_po` rows** via Container Number / HBL Number — requires `purchase_orders` schema to carry those fields; verify in v1.13 scout.
- Per-recipient (user-scoped) notifications instead of account-scoped — current `notifications` table is `account_id`-scoped; a user-scoped channel needs separate plumbing.
- Bulk resolve (multi-select rows in mapping view → assign same PO).
- Audit columns (`resolved_by`, `resolved_at`) on shipments — useful for compliance trail; not required for MVP.

## Out of Scope (v1.12)

- Re-implementation of any Phase 42 infrastructure (`po_shipment_links`, `kit.normalize_po_number`, auto-link trigger, additive RLS) — these stay UNCHANGED.
- New email-infrastructure decisions — must reuse existing `@kit/mailers`. If Resend/SMTP is unconfigured in an environment, email is non-fatal.
- New permission enum values (reuse `shipments.manage`).
- Changes to the `purchase_orders.po_status` enum (`draft / active / shipped / closed`) — that is a different concept from the new shipment-side `po_link_status`.
- LSP-side ability to resolve mappings — Lovisa-only operation.
- Backfill of historical shipments where `po_number` is unexpectedly malformed (Phase 42 backfill already linked the matchable ones).

## Traceability

| REQ-ID | Phase | Status | Success criterion |
|--------|-------|--------|-------------------|
| POOPT-SCHEMA-01 | Phase 43 | Complete | Migration applies; `po_number` accepts NULL; existing rows unaffected. |
| POOPT-SCHEMA-02 | Phase 43 | Complete | `raw_po_reference` column present; raw LSP value stored verbatim without normalization. |
| POOPT-SCHEMA-03 | Phase 43 | Complete | `shipment_po_link_status` enum and `po_link_status` column exist; backfill populates `'matched'` where `po_number IS NOT NULL`, `'no_po'` where NULL. |
| POOPT-PARSE-05 | Phase 43 | Complete | Trigger function body has explicit NULL guard; confirmed no-op on NULL po_number event in local psql. |
| POOPT-PARSE-01 | Phase 44 | Pending | Blank PO field → `status = 'no_po'`; never error; never dropped. |
| POOPT-PARSE-02 | Phase 44 | Pending | Unknown PO reference → `status = 'unmatched'`; raw value in `rawPoReference`. |
| POOPT-PARSE-03 | Phase 44 | Pending | 9/9 Vitest baseline green + ≥4 new tests (2 per new branch) green in same commit. |
| POOPT-PARSE-04 | Phase 44 | Pending | `ParseResult.summary` includes `unmatchedCount` and `noPoCount` alongside existing counts. |
| POOPT-NOTIFY-01 | Phase 44 | Pending | Single in-app notification per batch for unmatched count ≥1. |
| POOPT-NOTIFY-02 | Phase 44 | Pending | Single in-app notification per batch for no_po count ≥1. |
| POOPT-NOTIFY-03 | Phase 44 | Pending | Single aggregated email per batch; non-fatal if mailer unconfigured. |
| POOPT-PILL-01 | Phase 45 | Pending | Grey `No PO` pill renders on Shipment List for `po_link_status = 'no_po'`. |
| POOPT-PILL-02 | Phase 45 | Pending | Grey `No PO` pill renders on Shipment Detail for `po_link_status = 'no_po'`. |
| POOPT-PILL-03 | Phase 45 | Pending | Amber `Unmatched` pill renders on Shipment List for `po_link_status = 'unmatched'`. |
| POOPT-PILL-04 | Phase 45 | Pending | Amber `Unmatched` pill renders on Shipment Detail for `po_link_status = 'unmatched'`. |
| POOPT-PILL-05 | Phase 45 | Pending | `raw_po_reference` displayed alongside amber pill on List and Detail. |
| POOPT-MAP-01 | Phase 46 | Pending | `/shipments/unmatched-pos` accessible from nav; lists all `po_link_status IN ('unmatched','no_po')` rows. |
| POOPT-MAP-02 | Phase 46 | Pending | Raw LSP reference visible for Unmatched rows alongside shipment context. |
| POOPT-MAP-03 | Phase 46 | Pending | PO typeahead search over `purchase_orders` for same account. |
| POOPT-MAP-04 | Phase 46 | Pending | Confirm mapping → shipment updated (`po_number`, `po_link_status='matched'`), `po_shipment_links` row inserted, pill removed on next render. |
| POOPT-MAP-05 | Phase 46 | Pending | `resolvePoMapping` server action blocks callers lacking `shipments.manage` permission before any DB write. |
| POOPT-AUTOLINK-01 | Phase 47 | Pending | Path A sweep: `normalize(raw_po_reference) = normalize(uploaded.po_number)` matching fires after PO batch upload. |
| POOPT-AUTOLINK-02 | Phase 47 | Pending | Confident single match → shipment linked, `po_link_status='matched'`, pill cleared. |
| POOPT-AUTOLINK-03 | Phase 47 | Pending | Ambiguous match → no auto-link; row stays in mapping view. |
| POOPT-AUTOLINK-04 | Phase 47 | Pending | Auto-link joins on `account_id`; cross-tenant link impossible. |
| POOPT-AUTOLINK-05 | v1.13 | Deferred | Path B (no_po rows via Container/HBL) — `purchase_orders` lacks container/HBL fields; deferred pending schema. Manual mapping view covers no_po rows in v1.12. |
| POOPT-DEPLOY-01 | Phase 47 | Pending | Local UAT — happy path upload: shipment matched, no pill. |
| POOPT-DEPLOY-02 | Phase 47 | Pending | Local UAT — unmatched PO: amber pill visible on list + detail, raw reference shown. |
| POOPT-DEPLOY-03 | Phase 47 | Pending | Local UAT — blank PO: grey pill visible on list + detail. |
| POOPT-DEPLOY-04 | Phase 47 | Pending | Local UAT — mapping view: admin assigns PO, pill removed. |
| POOPT-DEPLOY-05 | Phase 47 | Pending | Local UAT — PO batch upload with matching reference: auto-link fires, pill cleared. |
| POOPT-DEPLOY-06 | Phase 47 | Pending | Migration clean on Dev; `supabase db diff` is no-op post-push. |
| POOPT-DEPLOY-07 | Phase 47 | Pending | Migration clean on QA; Nagi UAT passes. |
| POOPT-DEPLOY-08 | Phase 47 | Pending | Migration clean on Prod; schema lockstep verified. |
| POOPT-DEPLOY-09 | Phase 47 | Pending | `/gsd-verify-work 43` passes; milestone closed via `/gsd-complete-milestone v1.12`. |

---

# Milestone v1.11 — Shipment Milestone Upload — Upsert + PO Auto-Linking (Phase 42)

## Goal

Convert the shipment milestone CSV upload from UPDATE-only to UPSERT semantics. Rows whose `PO Number` matches an existing shipment in the same account continue to update milestone fields; rows whose `PO Number` matches no existing shipment **create** a new shipment. Newly created shipments are eagerly linked to a matching `purchase_orders` row in the same account if one exists, and a database trigger auto-creates the `po_shipment_links` junction row whenever a future PO with that number is inserted (or its `po_number` is corrected).

## Source Documents

- SPEC: `.planning/phases/42-shipment-upload-po-optional-with-deferred-auto-linking/42-SPEC.md`
- CONTEXT: `.planning/phases/42-shipment-upload-po-optional-with-deferred-auto-linking/42-CONTEXT.md`
- RESEARCH: `.planning/phases/42-shipment-upload-po-optional-with-deferred-auto-linking/42-RESEARCH.md`
- Branch: `feat/v1.11-shipment-po-optional`

## Requirements

### SHIP (Shipment Upload — Upsert + PO Auto-Linking)

- [ ] **SHIP-01**: CSV upload creates a new shipment when no existing shipment in the account matches the row's `PO Number` (replaces today's `'PO not found in system'` rejection at `upload-actions.ts:362–373`).
- [ ] **SHIP-02**: When the CSV `PO Number` matches more than one existing shipment in the account, the row is rejected with a clear `'Ambiguous PO Number — N shipments match.'` error — no update applied.
- [ ] **SHIP-03**: New shipments derive `order_placement_date` via fallback chain: `booking_date` → `etd` → upload date (server-side `now()::date`). CSV format is unchanged.
- [ ] **SHIP-04**: When a new shipment is created via upload, the action eagerly inserts a `po_shipment_links` row if a matching `purchase_orders` row exists in the same account.
- [ ] **SHIP-05**: A new `AFTER INSERT OR UPDATE OF po_number ON public.purchase_orders FOR EACH ROW` trigger auto-creates `po_shipment_links` rows for shipments waiting on the PO.
- [ ] **SHIP-06**: No `po_shipment_links` row is ever created with `shipments.account_id != purchase_orders.account_id`. Both eager and deferred paths join on `account_id`.
- [ ] **SHIP-07**: The INSERT policy on `po_shipment_links` is extended with an additive `OR can_manage_shipments(account_id)` clause so LSP users (with `shipments.manage` but not `purchase_orders.manage`) can complete the eager-link path.
- [ ] **SHIP-08**: A one-time SQL backfill executed during the Phase 42 deploy creates `po_shipment_links` rows for every pre-existing shipment-PO pair that matches.
- [ ] **SHIP-09**: Schema changes (RLS policy update, new trigger, backfill) apply cleanly to Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Prod (`kobqncidlxkzzsukdpzp`) via `supabase db push`. Schema 74 source-of-truth file stays in lockstep so future `supabase db diff` runs are no-ops.

## Future Requirements (Deferred)

Per `42-CONTEXT.md <deferred_ideas>`:
- Bulk-aware statement-level trigger optimization (if PO upload volumes exceed thousands per RPC call)
- Soft-delete for `po_shipment_links`
- `raw_po_reference` column on `po_shipment_links` (rejected after codebase scout — `shipments.po_number` already serves this role)
- Manual UI for resolving ambiguous-match rows (SHIP-02)
- Backfill of historical shipments missing a `po_number` entirely
- Multi-PO upload via the milestone CSV (CSV stays one-PO-per-row)

## Out of Scope

Per `42-SPEC.md` Boundaries — Out of scope:
- CSV template format changes (`Order Placement Date` is NOT added; SHIP-03 fallback covers the requirement)
- `raw_po_reference` column on `po_shipment_links`
- Making `po_shipment_links.purchase_order_id` nullable (stays NOT NULL)
- Partial unique index on `po_shipment_links` for null-`po_id` rows (moot — `purchase_order_id` stays NOT NULL)
- `resolved_by` / `resolved_at` audit columns
- Manual UI for ambiguous-match resolution
- Backfill of historical shipments missing PO number entirely
- Changes to `purchase_orders` bulk-upload RPC (Schema 76)
- New permission enum values

## Traceability

| REQ-ID  | Phase    | Success criterion |
|---------|----------|-------------------|
| SHIP-01 | Phase 42 | AC-01: Uploading CSV row with `PO Number='NEWPO-001'` (no matching shipment) creates new shipment; preview reports `status: 'create'`, NOT `status: 'error'`. |
| SHIP-02 | Phase 42 | AC-03: Two shipments with `po_number='DUP-001'` + CSV row matching → row reported with `status: 'error'`, `errorReason` containing `'Ambiguous PO Number'`; both seeded shipments unchanged after confirm. |
| SHIP-03 | Phase 42 | AC-04, AC-05, AC-06: `order_placement_date` derived via `booking_date` → `etd` → upload-date fallback chain. |
| SHIP-04 | Phase 42 | AC-07, AC-08: With matching PO, exactly one `po_shipment_links` row created on upload; without matching PO, zero junction rows. |
| SHIP-05 | Phase 42 | AC-09, AC-10, AC-11: Trigger fires on PO INSERT and on UPDATE OF `po_number`; idempotent on no-op UPDATEs and structurally inert on non-`po_number` UPDATEs. |
| SHIP-06 | Phase 42 | AC-12, AC-13: Cross-tenant linking impossible on both eager and deferred paths. |
| SHIP-07 | Phase 42 | AC-15, AC-16: LSP user with `shipments.manage` only can INSERT junction; user with neither permission denied. |
| SHIP-08 | Phase 42 | AC-17, AC-18: Backfill links every matchable pre-existing pair exactly once; re-run is no-op. |
| SHIP-09 | Phase 42 | AC-19, AC-20: Migration applies cleanly to Dev → QA → Prod; `supabase db diff` post-deploy is no-op. |

---

# Milestone v1.9 — Super Admin Delete User FK Migration (TRZ-7)

## Goal

Enable hard deletion of `auth.users` rows by a Super Admin without the call failing on `foreign_key_violation` (SQLSTATE 23503) from dependent rows in domain tables. Give every FK column referencing `auth.users(id)` an explicit, intentional `ON DELETE` action (CASCADE or SET NULL) that matches data-retention requirements.

## Source Documents

- Debug artifact: `.planning/debug/super-admin-delete-user-fails.md` (enumerates the ~15 blocking FK columns)
- Branch: `fix/trz7-delete-user-fk` (service-layer error surfacing already landed in commit 98008cb6)

## Requirements

### USR (Super Admin Delete User FK Migration)

- [ ] **USR-01**: A Super Admin hard-deleting an `auth.users` row via the admin UI succeeds end-to-end for a user who has rows in every class of dependent domain table (accounts, accounts_memberships, invoice_audit_trail, rate_card_comments, shipment_documents, inaudit-core created_by/updated_by tables, shipment tracking tables, master_bills, purchase_orders, po_shipment_links, ai_token_usage, etc. as enumerated in the debug artifact). No `foreign_key_violation` (SQLSTATE 23503) is raised.

- [ ] **USR-02**: Every FK column in `public.*` (and other exposed schemas) that references `auth.users(id)` has an explicit `ON DELETE` action — CASCADE, SET NULL, or NO ACTION with documented justification. A verification query against `information_schema.referential_constraints` / `pg_constraint` returns zero unintended `NO ACTION` / `RESTRICT` rows pointing at `auth.users`.

- [ ] **USR-03**: Per-column ON DELETE policy decisions (CASCADE vs SET NULL, and whether NOT NULL must be dropped) are recorded in the phase plan with a rationale line per column. Policies align with data-retention intent: audit rows that should outlive the user → SET NULL (column made nullable); rows that are useless without the user (e.g. personal ownership relationships already covered by `accounts.primary_owner_user_id ON DELETE CASCADE`) → CASCADE.

- [ ] **USR-04**: PgTAP tests in `apps/web/supabase/tests/` cover (a) delete-user success with dependent rows present in each class of referencing table, (b) SET NULL columns are actually `NULL` after delete, (c) CASCADE rows are actually absent after delete, (d) no orphan rows remain that break referential integrity elsewhere. Test suite exits 0.

- [ ] **USR-05**: The migration applies cleanly via `supabase db push` in Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Prod (`kobqncidlxkzzsukdpzp`) with no manual intervention, and the post-deploy smoke check (Super Admin deletes a disposable test user created specifically for the check) passes in each environment. The `supabase/schemas/` snapshot is updated to keep schema + migrations in sync for future `supabase db diff` runs.

## Future Requirements (Deferred)

- **Soft-delete workflow for `auth.users`** — e.g. a `deleted_at` column + views that hide deleted users. Out of scope: TRZ-7 is specifically about fixing hard delete, not introducing soft delete. Track as a future consideration if data-retention requirements change.
- **Admin UI confirmation / type-to-confirm for delete** — improves safety but is separate UX work.
- **Automated FK-action linter** — a CI check that fails if new FK columns referencing `auth.users(id)` are added without an explicit `ON DELETE` action. Useful but defer until this migration lands.

## Out of Scope

- **Soft-delete introduction** — see Deferred.
- **Changes to the `deleteUserAction` server action or admin UI** — error surfacing already landed in 98008cb6; no further app-layer changes planned in this phase.
- **Cascading changes in other schemas** — e.g. the `kit.*` helper functions are not modified; only FK actions in `public.*` schemas are changed.
- **Backfill / data cleanup of existing orphaned rows** — if any orphans pre-exist, they are handled opportunistically by the migration (SET NULL is idempotent; CASCADE would never fire on orphans). A dedicated data cleanup job is out of scope.

## Traceability

| REQ-ID   | Phase    | Success criterion |
|----------|----------|-------------------|
| USR-01   | Phase 32 | SC-1: Super Admin deleting a real production user (with dependent rows across all listed tables) succeeds without a Postgres foreign-key-violation. |
| USR-02   | Phase 32 | SC-2: Every FK column referencing `auth.users(id)` has an explicit `ON DELETE` action — verified by a query against `pg_constraint` / `information_schema`. |
| USR-03   | Phase 32 | SC-3: NOT NULL columns that cannot become NULL are handled by CASCADE of their owning row, or made nullable + SET NULL, per an explicit per-column decision in the plan. |
| USR-04   | Phase 32 | SC-4: PgTAP tests exercise delete-with-dependents and verify SET NULL / CASCADE behavior per column class; suite passes locally. |
| USR-05   | Phase 32 | SC-5: Migration applies cleanly via `supabase db push` on Dev / QA / Prod, and the post-deploy smoke check (Super Admin deletes a test user) passes in each environment. |

---

# Milestone v1.8 — Password Recovery Token Fix (archived)

## Goal

Prevent corporate email scanners from pre-consuming single-use password recovery tokens by introducing a server-side redirect route that mints a fresh token on real user click. Mirror the existing `/join/accept` invitation pattern so the rest of the auth surface stays untouched.

## Source Documents

- Spec: `.planning/GSD_PasswordRecoveryTokenFix.md`
- Pattern reference: `apps/web/app/join/accept/route.ts`
- Notion: `3449a11320b681efbbd2d90a422a6e34`

## Requirements

### AUTH (Password Recovery Token Flow)

- [ ] **AUTH-01**: User can receive a password recovery email whose link survives corporate-scanner pre-fetch — a new server route `/auth/reset-password-accept` receives `token_hash` + `type=recovery`, mints a fresh recovery token via `admin.generateLink({ type: 'recovery' })`, and redirects to `/auth/verify-email` with the fresh token.

- [ ] **AUTH-02**: User clicking the recovery email lands on the password reset page in one hop with no extra clicks, no intermediate confirmation screen, and no visible error state (happy path).

- [ ] **AUTH-03**: Password-recovery email template in Supabase Auth points at `/auth/reset-password-accept` in Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Prod (`kobqncidlxkzzsukdpzp`) — manual post-deploy step documented and verified in each environment.

- [ ] **AUTH-04**: Invite flow, magic link flow, and email confirmation flow continue to function unchanged — no code paths outside the recovery route are modified, verified by exercising each flow end-to-end.

- [ ] **AUTH-05**: Genuine expired or invalid recovery token surfaces a clear, user-facing error on `/auth/verify-email` (no silent failure, no 500, no blank screen).

## Future Requirements (Deferred)

_None — this is a narrowly scoped bug-fix milestone._

## Out of Scope

- **Invite flow redesign** — already uses the correct pattern via `/join/accept`
- **Magic link flow redesign** — not affected by scanner pre-consumption in current reports
- **Email confirmation flow redesign** — not affected by scanner pre-consumption in current reports
- **Rate limiting of `admin.generateLink` calls** — Supabase handles at provider level; defer unless abuse observed
- **Automated Supabase template deployment** — templates updated manually per environment; automation deferred
- **Changes to `/auth/verify-email/page.tsx`** — explicitly no changes per spec

## Traceability

| REQ-ID   | Phase    | Success criterion |
|----------|----------|-------------------|
| AUTH-01  | Phase 31 | SC-2: Scanner pre-fetch is harmless; new route mints a fresh token and redirects, leaving the original recovery token available for the real user. |
| AUTH-02  | Phase 31 | SC-1: User clicking the recovery email lands on the password reset page in one hop — no extra clicks, no intermediate screen, no error. |
| AUTH-03  | Phase 31 | SC-3: Password recovery email in Dev / QA / Prod points at `/auth/reset-password-accept`, verified in each Supabase Auth dashboard and by clicking a real email in each environment. |
| AUTH-04  | Phase 31 | SC-5: Invite acceptance, magic-link sign-in, and email-confirmation flows continue to work end-to-end with no regressions. |
| AUTH-05  | Phase 31 | SC-4: Genuinely expired or invalid recovery token surfaces a clear, user-facing error on `/auth/verify-email` — no 500, no blank screen, no silent failure. |
