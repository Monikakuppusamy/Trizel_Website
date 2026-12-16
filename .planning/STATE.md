---
gsd_state_version: 1.0
milestone: v1.8
milestone_name: Password Recovery Token Fix
status: executing
stopped_at: Plan 49-08 (env-isolation gate) complete — code committed, gate active in /api/email/ingest
last_updated: "2026-05-24T00:45:23.243Z"
last_activity: 2026-05-23
progress:
  total_phases: 19
  completed_phases: 15
  total_plans: 84
  completed_plans: 78
  percent: 93
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-05-01)

**Core value:** Customers can track every shipment from order placement to empty return in one place, with at-risk flagging that surfaces delays before they become problems.
**Current focus:** Phase 49 — Email Ingestion Domain — Env-Specific Subdomains

## Current Position

Phase: 49 (Email Ingestion Domain — Env-Specific Subdomains) — EXECUTING
Plan: 6 of 7
Status: Ready to execute
Last activity: 2026-05-23

Progress: `█████░░░░░` 53% (1/5 phases formally complete + Phase 44 awaiting verification, 9/17 plans complete)

## Deferred Items

Items acknowledged at v1.10 milestone close on 2026-04-27 (not blockers for v1.10; carried into next milestone):

| Category | Item | Status | Notes |
|----------|------|--------|-------|
| uat | Phase 31 (v1.8) HUMAN-UAT | partial — 3 pending | v1.8 milestone work, not v1.10 |
| verification | Phase 31 (v1.8) VERIFICATION | human_needed | v1.8 milestone work, not v1.10 |
| uat | Phase 37 (v1.10) UAT | skipped | Pure server-only library function — no user surface; covered by Phase 40 + unit tests |
| uat | Phase 38 (v1.10) UAT | partial | Rate-card regression test deferred by user; primary contract covered by 46-test vitest |
| debug | super-admin-delete-user-fails | partially_fixed | v1.9 work — service-layer error surfacing landed on `fix/trz7-delete-user-fk`; FK migration in Phase 32 |
| debug | unlinked-hbls-not-rendering | diagnosed | Pre-existing; silent error swallowing in getHierarchyViewData |
| debug | vendor-rate-card-access-denied | ready_to_plan | Pre-existing; missing vendor path in getRateCardById |
| quick_tasks | 24 historical quick-task slugs | missing summaries | All shipped per Quick Tasks Completed table; SUMMARY.md never authored |
| todo | extract-uom-display-formatter | pending | Tracked in `.planning/todos/pending/2026-04-11-extract-uom-display-formatter-into-shared-util.md` |
| todo | rate-comparison-ux-overhaul | pending | Tracked in `.planning/todos/pending/2026-04-13-rate-comparison-ux-overhaul.md` |
| plan | Plan 36-02 (Playwright e2e for UPLD-01/UPLD-06) | deferred post-go-live | Recorded in `36-VALIDATION.md` |
| future | POOPT-AUTOLINK-05 Path B | deferred to v1.13 | No-PO rows via Container/HBL auto-link — `purchase_orders` lacks container_number / shipment_number fields |

## Accumulated Context

### Decisions

See .planning/PROJECT.md Key Decisions table for full log.

v1.10 (TRZ-13 Multi-PO Upload) decisions archived in `.planning/milestones/v1.10-ROADMAP.md` Milestone Summary section.

**v1.12 key decisions:**

| Decision | Rationale |
|----------|-----------|
| `po_link_status` column name (not `po_status`) | Avoids collision with `purchase_orders.po_status` enum (`draft/active/shipped/closed`). The spec uses "po_status" conceptually in Section 4.5 — this is NOT the column name. |
| `shipment_po_link_status` Postgres enum type name | Distinct type prevents accidental union with `po_status` enum at the ORM/query layer. |
| 5-phase structure (43–47) vs 7 research sub-phases | Merges Schema+TriggerGuard (43), Parser+NotifyService (44) to meet Tue 5 May deadline. All hard dependency constraints preserved: schema before parser, notify before confirm, pills before mapping view, auto-link last. |
| Trigger extension via CREATE OR REPLACE (not new trigger) | Section 4.6 Path A auto-link added to existing `kit.trg_purchase_orders_auto_link_shipments()` body. Avoids ordering ambiguity of two triggers on same table/event. |
| Path B deferred to v1.13 | `purchase_orders` has no `container_number` / `shipment_number` fields — confirmed by research reading `schemas/70-purchase-orders-core.sql`. Manual mapping view covers `no_po` rows in v1.12. |
| `raw_po_reference` stored verbatim, normalized at query time | `raw_po_reference` preserves what the forwarder submitted exactly. `kit.normalize_po_number()` applied only in SQL comparisons. Never normalize at write time. |
| Aggregated notifications: 1 per batch | A 37-row CSV upload produces exactly 1 in-app notification and 1 email, not 37. Hard requirement. |
| Admin client for notifications INSERT | `notifications` table grants INSERT to `service_role` only. `getSupabaseServerAdminClient()` used in `upload-notification.service.ts`. |
| Non-fatal email notification | If Resend/SMTP unconfigured in an environment, mailer failure is caught/logged — shipment import is never rolled back. |

- [Phase 50]: Rate-validation service must be read-only on invoice_line_items — verified by regression test that records every from(table).method tuple and fails on any INSERT/UPDATE/DELETE against the contested table
- [Phase 50]: Plan 50-16: read-boundary normalizer (Option A) maps legacy unit_rate/currency JSONB aliases to canonical rate/currency_code — production data untouched (in-memory only); first invocation of the read-boundary normalizer pattern in the codebase
- [Phase 50-editable-invoice-detail-fields]: Plan 50-17: Single-write multi-currency action to extracted_data.line_items (canonical key); retire the zombie multi_currency_line_items JSONB key; audit table_name preserves Plan 50-13 / applyJsonbSectionUpdate convention
- [Phase 50-editable-invoice-detail-fields]: Plan 50-18: New 'extracted' invoice_status enum value separates "AI extraction complete, awaiting validation" from the previously-overloaded 'processing' state. Revised EDITABLE_STATUSES = [received, processing, extracted, discrepancy_found] / TERMINAL_STATUSES = [validated, approved, paid, disputed] — 'validated' is now read-only. Cron promotion (extracted -> validated/discrepancy_found) uses .eq('status','extracted') WHERE precondition to race-guard against user-initiated transitions.
- [Phase 49]: Plan 49-01: Conservative Task 1 scope — only NEXT_PUBLIC_EMAIL_INGEST_DOMAIN + EMAIL_SENDER touched per plan instructions; other CONTEXT.md D-11 keys (EMAIL_FROM/EMAIL_REPLY_TO/SUPPORT_EMAIL/CONTACT_EMAIL) deferred to plans 49-02/49-03.
- [Phase 49]: Plan 49-01: turbo.json globalEnv closed pre-existing 4-var gap (EMAIL_FROM/EMAIL_REPLY_TO/SUPPORT_EMAIL/NEXT_RESEND_WEBHOOK_SECRET were consumed but not in cache list) plus added NEXT_PUBLIC_EMAIL_INGEST_DOMAIN — single sweep, no reordering.
- [Phase 49]: Plan 49-02: No 'server-only' on lib/env/email-domain.ts — module imported from 'use client' components in Plan 49-03; NEXT_PUBLIC_ is dual-runtime safe (build-time inlined).
- [Phase 49]: Plan 49-02: test/setup.ts pre-seeds NEXT_PUBLIC_EMAIL_INGEST_DOMAIN + EMAIL_SENDER + EMAIL_FROM + SUPPORT_EMAIL (4 vars) but NOT EMAIL_REPLY_TO / CONTACT_EMAIL — the refactor punch list shows only these 3 are validated at module top in Phase 49.
- [Phase 49]: Plan 49-03: vitest.config.ts resolve alias for @kit/supabase/hooks/use-supabase was pre-existing-missing — required so Vite's import-analysis can resolve transitively-imported workspace hooks even when vi.mock substitutes the runtime value. Mirrors the matching use-user alias one line above.
- [Phase 49]: Plan 49-03: Realtime hook mock shape must match real contract { statuses: Map, isConnected: boolean } — the plan's stub { invoices: [], isLoading: false } was a hypothesis; reading use-invoice-realtime.ts surfaced the truth (component reads statuses.size at line 78).
- [Phase 49]: Plan 49-03: container.querySelector('code') + whitespace-normalized textContent comparison preferred over screen.getByText matcher when ancestor/descendant share composed textContent (avoids getMultipleElementsFoundError).
- [Phase 49]: Plan 49-04: Hardened 9 server-side mail consumers with module-load Zod validation (D-03). One multi-var Zod object schema replaces 6 inline EMAIL_SENDER||EMAIL_FROM||noreply@trizel.ai chains in subscription-request-actions.ts. notification-service.ts env read MOVED from class method body to module top per tripwire #4.
- [Phase 49]: Plan 49-04: Three NEW grep-surfaced route handlers (admin/accounts/create, admin/accounts/resend-invitation, team-accounts/[accountId]/partners/invite) folded into the EMDOMAIN-02 sweep per tripwire #2. partner-actions.ts noreply@example.com (not trizel.ai) addressed per tripwire #1.
- [Phase 49]: Plan 49-06: 49-DEPLOY.md runbook reproduces all 6 RESEARCH.md pitfalls verbatim in Section 6 so plan 49-05's operator does not re-read RESEARCH.md mid-cutover; cross-references between Section 3, Section 5.2, and Section 6/Pitfall 1 make .env.qa-documentation-only + Zod-hard-fail + NEXT_PUBLIC_-inlining warnings mutually reinforcing.

### Pending Todos

- [Extract UOM display formatter into shared util and apply everywhere](./todos/pending/2026-04-11-extract-uom-display-formatter-into-shared-util.md) — rate-card UOM column shows long-form ("per container") for upload charges and short codes ("CNTR") for template charges side-by-side; fix landed on lane-pairs-accordion only, needs to extend to 4 other components.

### Blockers/Concerns

- Confirm `purchase_orders` has no `container_number` / `shipment_number` fields before Phase 43 plan is written (research says NO — Path B deferred; verify at plan time by reading `schemas/70-purchase-orders-core.sql`).
- Confirm Resend/SMTP env vars are set in Dev/QA/Prod before Phase 44 notification service is declared complete (non-fatal either way, but affects QA test of email notification AC 5.3).

### Quick Tasks Completed

| # | Description | Date | Commit | Status | Directory |
|---|-------------|------|--------|--------|-----------|
| 11 | HOTFIX: accept_invitation function missing SECURITY DEFINER | 2026-03-14 | 13086479 | [11-hotfix-accept-invitation-function-missin](./quick/11-hotfix-accept-invitation-function-missin/) |
| 12 | Fix shipment export B3 silent failure (last_modified -> updated_at) and add MBL Number column | 2026-03-14 | aad7d075 | [12-fix-shipment-export-b3-silent-failure-wr](./quick/12-fix-shipment-export-b3-silent-failure-wr/) |
| 13 | Fix B1 blank button in PageHeader and B2 HBL dark header styling | 2026-03-14 | e930c797 | [13-fix-b1-blank-button-in-pageheader-and-b2](./quick/13-fix-b1-blank-button-in-pageheader-and-b2/) |
| 14 | Security scan: npm audit, grep patterns, vendor permissions, input validation, console.log | 2026-03-15 | 834af558 | [14-security-scan-npm-audit-grep-patterns-fo](./quick/14-security-scan-npm-audit-grep-patterns-fo/) |
| 260323-p9y | Make order_placement_date nullable on shipments table | 2026-03-23 | 2f4ee0db | [260323-p9y-make-order-placement-date-nullable-on-sh](./quick/260323-p9y-make-order-placement-date-nullable-on-sh/) |
| 260315-pey | Azure Blob Storage automated database backup — Dev environment | 2026-03-15 | f76ccc63 | [260315-pey-azure-blob-storage-automated-database-ba](./quick/260315-pey-azure-blob-storage-automated-database-ba/) |
| 260406-k8j | Fix LSP onboarding Skip for now redirect to LSP dashboard | 2026-04-06 | 8f54dc68 | [260406-k8j-fix-lsp-onboarding-skip-for-now-redirect](./quick/260406-k8j-fix-lsp-onboarding-skip-for-now-redirect/) |
| 260406-tof | Allow LSP users to skip profile completion — fix guard bouncing them back | 2026-04-07 | 2658f05a | [260406-tof-allow-lsp-users-to-skip-profile-completi](./quick/260406-tof-allow-lsp-users-to-skip-profile-completi/) |
| 260409-f11 | Fix rate card upload bugs: vendor_relationships gate + silent error swallowing | 2026-04-09 | 8b445474, f6b0f6aa, b792310b | | [260409-f11-fix-rate-card-upload-bugs-vendor-relatio](./quick/260409-f11-fix-rate-card-upload-bugs-vendor-relatio/) |
| 260409-qpr | fix vendor_account_id in fast-upload membership bypass | 2026-04-10 | bb0c9961 | Verified | [260409-qpr-fix-vendor-account-id-in-fast-upload-mem](./quick/260409-qpr-fix-vendor-account-id-in-fast-upload-mem/) |
| 260418-gds | fix postgrest alias mismatch in vendor pending approvals filter | 2026-04-18 | c622d6ba | | [260418-gds-fix-postgrest-alias-mismatch-in-vendor-p](./quick/260418-gds-fix-postgrest-alias-mismatch-in-vendor-p/) |
| 260419-i25 | fix(TRZ-8) vendor access-denied on LSP rate card detail page (revised: vendor-membership + vendor_account_id match) | 2026-04-19 | 77e755a0, 66c27dad | Pending UAT | [260419-i25-fix-vendor-access-denied-to-rate-card-on](./quick/260419-i25-fix-vendor-access-denied-to-rate-card-on/) |
| 260419-r6o | TRZ-8 cleanup: remove debug logs, scope LSP list by customer assignments, relax getRateCardById vendor access | 2026-04-20 | 791ec23f, 5ed36880, f3e89ecd | | [260419-r6o-remove-all-trz-8-debug-console-log-state](./quick/260419-r6o-remove-all-trz-8-debug-console-log-state/) |
| 260427-cyf | TRZ-48 — 9 UI/UX bugs on PO Upload flow (stat cards, status pills, dynamic confirm count, expandable error rows, empty-state flash, line items headers, linked shipments link) | 2026-04-27 | a58f0f7b, 2d02f95f, 4eafaeb6, b7afafe6 | | [260427-cyf-trz-48-ui-bug-fixes](./quick/260427-cyf-trz-48-ui-bug-fixes/) |
| 260427-m3x | TRZ-48 followup — CRITICAL line-items RPC fix (orphan po_line_items → canonical purchase_order_line_items), upload preview stat-card chrome (extracted shared StatCard primitive), PO detail breadcrumb shows po_number instead of UUID | 2026-04-27 | bea290e5, 2a193372, e3ee82ca, eb7ba33b | | [260427-m3x-trz-48-followup-line-items-rpc-stat-card](./quick/260427-m3x-trz-48-followup-line-items-rpc-stat-card/) |
| 260427-n79 | TRZ-49 verification — PO↔Shipment M:N schema PASS (pair-unique only, RLS gated by purchase_orders.view/manage, all LSP roles covered). Read-only — no code changes | 2026-04-27 | (docs only) | Verified | [260427-n79-trz-49-verify-po-shipment-many-to-many-s](./quick/260427-n79-trz-49-verify-po-shipment-many-to-many-s/) |
| 260427-nf5 | TRZ-50 retire old single-PO AI extraction upload flow — delete PoUploadDialog + PoReview components + [id]/review route + po-parser.ts; trim po-actions.ts and po-schemas.ts; rewire Upload PO CTAs to /purchase-orders/upload; draft status no longer reachable via UI (enum preserved) | 2026-04-27 | cc0dce63, 1edb14c9, e1062da8 | | [260427-nf5-trz-50-retire-old-single-po-upload-ai-fl](./quick/260427-nf5-trz-50-retire-old-single-po-upload-ai-fl/) |
| 260427-nus | TRZ-55 remove PO upload success screen — Confirm Upload now redirects to /purchase-orders with a toast on success/partial-success; removed confirmed flowState, uploadResult state, and dead i18n keys | 2026-04-27 | 137be954 | | [260427-nus-trz-55-remove-upload-success-screen-redi](./quick/260427-nus-trz-55-remove-upload-success-screen-redi/) |
| 260427-oew | TRZ-56/57/58/59 four UI fixes — currency code prefix on PO line item totals (TRZ-56); raw_file_name persisted on RPC INSERT+UPDATE via migration 20260427230150 (TRZ-57, Option B); preview table pinned errors + 25-per-page pagination (TRZ-58); sticky Cancel/Confirm action bar (TRZ-59) | 2026-04-27 | 4bd352a9, 9458f9cd, 5a1128fc, 2a136a66 | | [260427-oew-trz-56-59-currency-filename-pagination-s](./quick/260427-oew-trz-56-59-currency-filename-pagination-s/) |
| 260427-pdv | TRZ-52 RPC additive merge on PO re-upload — skip-if-exists on (purchase_order_id, lovisa_item_no) via partial unique index + INSERT ... ON CONFLICT DO NOTHING; new rows append after existing via sort_order offset; existing line items preserved unchanged. Migration 20260427232258 applied. TS contract unchanged | 2026-04-27 | cf9eddfe | | [260427-pdv-trz-52-rpc-additive-merge-on-po-re-uploa](./quick/260427-pdv-trz-52-rpc-additive-merge-on-po-re-uploa/) |
| 260427-swi | TRZ-60 system-owned revision counter (revision_number int, monotonic per (account_id, po_number); FOR UPDATE row lock; Excel revision ignored) + TRZ-61 per-upload change history (new public.po_upload_history table; one row per confirmed upload with revision/timestamp/filename/summary; UI surface on PO detail). Migration 20260428015748 applied. TS payload contract preserved (RPC ignores p_po revision) | 2026-04-28 | 1014345e, 5eda912a | | [260427-swi-trz-60-trz-61-system-owned-revision-and-](./quick/260427-swi-trz-60-trz-61-system-owned-revision-and-/) |

## Session Continuity

Last session: 2026-05-24T00:45:23.231Z
Stopped at: Plan 49-08 (env-isolation gate) complete — code committed, gate active in /api/email/ingest
Last activity: 2026-05-23 — Plan 50-18 shipped on phase-50/follow-ups-15-16-17 branch. 7 new atomic commits (a536fba5..7f67d3e9). Edge fn redeploy to QA/Prod and supabase typegen against synced remote are deferred ops steps. Session paused with commit 7f67d3e9 + SUMMARY/STATE/ROADMAP docs commit.

v1.13 phase status:

- Phase 48: ✅ Closed via ops fix (secrets), no code change.
- Phase 49 (email domain → env-specific subdomains): 🔵 Not yet discussed.
- Phase 50 (editable invoice details): ✅ Shipped to develop. QA/Prod promotion pending. 3 follow-up plans queued (50-15, 50-16, multi-currency-crud).

Open v1.12 carry-over (paused since 2026-05-03):

- Phase 46 Mapping/Resolution View: corrective db push + `/gsd-verifier 46` + human UAT still pending.
- Phase 47 not yet started.

Resume file: .planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-08-SUMMARY.md
Next command: Phase 50 is complete (18/18 plans done). v1.13 next steps: (a) edge fn redeploy to QA/Prod (ops) for process-invoice + process-incoming-emails to surface 'extracted' status writes outside local; (b) supabase typegen run against remote-synced local DB to regenerate database.types.ts cleanly; (c) cleanup plan for pre-existing 'pending_rate_card' enum drift in schemas/55-invoices.sql vs live DB; (d) Phase 49 (email domain → env-specific subdomains) not yet discussed.
