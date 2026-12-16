# Trizel — Shipment Tracking Module

## What This Is

A shipment tracking module for the Trizel freight/logistics platform that enables customers (shippers) and LSPs (forwarders) to track ocean freight shipments through a 3-level hierarchy (MBL → HBL → Container → PO) with a 14-milestone lifecycle. Includes dashboard with KPIs, hierarchy drill-down with milestone inheritance, global search across all entity types, CSV/Excel template upload, risk engine with at-risk auto-flagging, export capabilities, document management with upload, version control, and cross-entity linking, in-app UAT feedback button for testers to report issues directly to GitHub and Notion, and a PO intake module with AI-assisted Excel extraction, PO-shipment linkage, status lifecycle management, and audit trail.

## Core Value

Customers can track every shipment from order placement to empty return in one place, with at-risk flagging that surfaces delays before they become problems.

## Requirements

### Validated

- ✓ Database schema: 5 tables with RLS — v1.0
- ✓ Shipment list with KPI cards, filtering, search — v1.0
- ✓ Shipment detail with milestone timeline, containers, audit log — v1.0
- ✓ Data ingestion via Excel/CSV templates with validation — v1.0
- ✓ Email forwarding with AI extraction of milestone dates — v1.0
- ✓ At-risk flagging with configurable lead time benchmarks — v1.0
- ✓ ETD/ETA change tracking with history and deltas — v1.0
- ✓ LSP portal with RLS-filtered shipment view — v1.0
- ✓ Export to Excel/CSV — v1.0
- ✓ Role-based dashboard routing restored — v1.1
- ✓ CustomerDashboard renders with real data for Lovisa — v1.1
- ✓ Rate card data cleaned: 1 per LSP, no outliers/duplicates — v1.1
- ✓ SCHM-01: MBL as first-class entity with vessel milestones — v1.2
- ✓ SCHM-02: Shipments link to parent MBL via nullable FK — v1.2
- ✓ SCHM-03: Container physical milestone fields — v1.2
- ✓ SCHM-04: ETA/audit MBL extensions with XOR constraints — v1.2
- ✓ NAV-01: MBL detail page with vessel timeline and linked entities — v1.2
- ✓ NAV-02: Container detail page with physical + inherited milestones — v1.2
- ✓ NAV-03: HBL detail with parent MBL link, breadcrumb, inheritance — v1.2
- ✓ NAV-04: Global hierarchy search with type-ahead and entity badges — v1.2
- ✓ LIST-01: MBL column in shipment table — v1.2
- ✓ LIST-02: Global search bar replacing table filter — v1.2
- ✓ LSP-01: MBL-grouped hierarchy cards (read-only, nav to detail) — v1.2
- ✓ LSP-02: HBL milestone progress bars (7-dot) — v1.2
- ✓ LSP-03: At-risk highlighting with red dots/background — v1.2
- ✓ INTG-01: Seed data for hierarchy demo — v1.2
- ✓ INTG-02: E2E verification across 5 screens — v1.2
- ✓ INTG-03: Zero new typecheck/lint errors — v1.2
- ✓ Document upload, storage, and retrieval for HBL and Container entities — v1.3
- ✓ Polymorphic document linking (HBL primary, Container cross-links) — v1.3
- ✓ Version control with append-only history and supersede logic — v1.3
- ✓ Collapsible documents section on HBL and Container detail pages — v1.3
- ✓ LSP portal document upload zone — v1.3
- ✓ 6 standard + 4 optional + custom document types — v1.3
- ✓ Signed URL downloads with expiry — v1.3
- ✓ 20MB file size limit, PDF/JPG/PNG/TIFF formats — v1.3
- ✓ Floating "Report Issue" button with environment gating (dev/qa only) — v1.5
- ✓ Feedback modal with auto-captured session context (URL, name, email) — v1.5
- ✓ Server-side GitHub Issue creation with structured labels and markdown body — v1.5
- ✓ GitHub Action syncing uat-feedback issues to Notion Tasks DB — v1.5
- ✓ Error resilience: modal stays open on failure, env var validation guard — v1.5
- ✓ PO data model (purchase_orders + line_items tables with RLS) — v1.6 Phase 24
- ✓ Excel file upload to Supabase Storage with raw file retention — v1.6 Phase 24
- ✓ AI-assisted field extraction with confidence scoring and review/confirm screen — v1.6 Phase 25
- ✓ PO-Shipment linkage with autocomplete on shipment creation — v1.6 Phase 26
- ✓ PO status lifecycle (Draft → Active → Shipped → Closed) with validation and audit trail — v1.6 Phase 27
- ✓ PO list filtering/search with URL-persisted state — v1.6 Phase 27
- ✓ PO detail page with grouped line items and change history — v1.6 Phase 27
- ✓ PO permission seeding for non-owner role access through RLS — v1.6 Phase 28
- ✓ PO-Shipment link/unlink fix (real DB id, not fake UUID) — v1.6 Phase 29
- ✓ Permission-based upload check (has_permission RPC, not role strings) — v1.6 Phase 29
- ✓ PERM-01: Owner-role user can update team name, slug, and logo via Settings — v1.7
- ✓ PERM-02: Owner-role user can delete a Purchase Order — v1.7
- ✓ PERM-03: Primary owner retains full capabilities after RLS changes — v1.7
- ✓ PERM-04: Non-owner roles without permissions still blocked — v1.7
- ✓ TPLT-01: Download Template button on PO list — v1.10 (Phase 35)
- ✓ TPLT-02: PO_Upload_Template_v1.xlsx with 14 input cols + Total formula + yellow/green/grey fills — v1.10 (Phase 34)
- ✓ TPLT-03: Template includes Instructions + Legend sheets — v1.10 (Phase 34)
- ✓ UPLD-01: `/purchase-orders/upload` accepts `.xlsx` only via drop+browse with error toast on wrong type — v1.10 (Phase 36)
- ✓ UPLD-02: Preview grid grouped by PO Number with summary header; blank rows silently skipped — v1.10 (Phases 39+40)
- ✓ UPLD-03: Per-row validation errors inline, all date variants parse via shared TRZ-20 parser — v1.10 (Phases 38+40)
- ✓ UPLD-04: Confirm Upload disabled while any PO has errors — v1.10 (Phase 40)
- ✓ UPLD-05: Cancel returns to empty state without route navigation — v1.10 (Phase 40)
- ✓ UPLD-06: Upload page renders empty dropzone independent of parser readiness — v1.10 (Phase 36)
- ✓ UPLD-07: File with zero data rows shows "No POs found" message — v1.10 (Phase 40)
- ✓ UPLD-08: Conflicting header values within same PO surface row-level errors — v1.10 (Phases 39+40)
- ✓ SAVE-01: Path C SELECT-then-INSERT-or-UPDATE on `(account_id, po_number)` with `SELECT … FOR UPDATE` row lock — no duplicates on re-upload — v1.10 (Phase 41 shipped with 3-tuple `(account_id, po_number, coalesce(revision,''))` plus override on `ON CONFLICT`; collapsed to 2-tuple post-ship by TRZ-60 once `revision_number` counter superseded user-supplied revision)
- ✓ SAVE-02: Line items merged under `purchase_order_id` on each upload — v1.10 (Phase 41 shipped full-replace; TRZ-52 inverted to **additive merge** skip-if-exists on `(purchase_order_id, lovisa_item_no)` post-ship 2026-04-27)
- ✓ SAVE-03: Upload confirm surfaces `X created / Y updated / Z errors` and lands the user on the PO list — v1.10 (Phase 41 shipped intermediate confirmed-state card; TRZ-55 replaced with toast + immediate `router.push` post-ship)
- ✓ SAVE-04: `po_type='local_pick'` defaults on INSERT only; preserved on UPDATE — v1.10 (Phase 41)

### Active

**Milestone v1.12 — ENH-ST-002 PO Optional on Shipment Upload** (Phase 43, planning)

- POOPT-SCHEMA-01..03: Drop NOT NULL on `shipments.po_number`, add `raw_po_reference TEXT`, add `po_link_status` enum/column with backfill
- POOPT-PARSE-01..05: Upload parser imports blank PO as `no_po`, unknown PO as `unmatched`, retains raw reference, drops zero rows, keeps 9/9 Vitest baseline green
- POOPT-PILL-01..05: Amber `Unmatched` + grey `No PO` pills on Shipment List + Detail; raw reference visible alongside Unmatched pill
- POOPT-MAP-01..05: `/shipments/unmatched-pos` mapping/resolution view (list, search, assign, confirm)
- POOPT-NOTIFY-01..03: In-app + email notifications fire on Unmatched/No PO batch import via existing `@kit/notifications/api` + `@kit/mailers`
- POOPT-AUTOLINK-01..05: On PO batch upload, auto-match Unmatched rows by `raw_po_reference`; confident-single-match guard; ambiguous → mapping view (Path B Container/HBL deferred pending schema verification)
- POOPT-DEPLOY-01..09: Local UAT (5 scenarios) + Dev/QA/Prod migration push + Phase verification + milestone close

**Milestone v1.8 — Password Recovery Token Fix** (code shipped; human UAT pending per 31-HUMAN-UAT.md)

- AUTH-01: Password recovery link survives corporate email scanner pre-fetch (fresh token minted server-side on real click) — _Code validated in Phase 31; live flow pending human UAT_
- AUTH-02: Invite, magic link, and email confirmation flows remain unaffected by the change — _Code guard validated in Phase 31; regression check pending human UAT_
- AUTH-03: Supabase Auth password-recovery email template points at the new server route in Dev, QA, and Prod — _Runbook shipped in Phase 31; dashboard template updates pending post-deploy operator step_

**Milestone v1.9 — Super Admin Delete User FK Migration** (Phase 32 planning)

- USR-01..05: See `.planning/ROADMAP.md` Phase 32 details

### Out of Scope

- TRCK-05: Email notifications — Requires email infrastructure not yet in place
- Forwarder API integrations — Template-only for v1, reduces complexity
- LCL (Less than Container Load) — FCL only, simplifies container data model
- Real-time vessel tracking — Requires external API subscriptions
- Mobile app — Web-first approach
- Multi-modal (air/rail) — Ocean freight only
- Bulk status update — Lower priority, defer to v2
- Delete shipment — Risky operation, defer with proper safeguards
- MBL edit UI from hierarchy view — Server actions ready, UI deferred
- EDI or API integration with Lovisa's source system — Excel-only for v1.6
- PDF parsing for POs — Excel only for v1.6, consistent template format
- Supplier management / vendor onboarding from PO data — Out of scope for v1.6
- PO approval workflow — Not needed, Property team uploads directly
- Bulk historical PO import (1,370 historical POs) — Deferred, focus on new PO flow
- ~~TRZ-14 Unmatched / No-PO mapping workflow — separate milestone (deferred from v1.10)~~ → promoted to v1.12 ENH-ST-002
- Per-row "Edit before save" inline editing in preview grid — current scope is "fix errors in spreadsheet, re-upload"; deferred from v1.10
- Supplier validation against vendor master — `supplier` is free-text in v1.10; cross-checking deferred
- Soft-delete for line items on PO upload — moot post-TRZ-52: re-upload now additively merges (existing line items preserved unchanged; only payload rows whose `lovisa_item_no` is new to the PO are inserted). Item-removal-by-re-upload is no longer a flow.

## Current State

**Latest milestone:** v1.10 TRZ-13 Multi-PO Upload (shipped 2026-04-26, archived 2026-04-27, audited 2026-04-28 → `tech_debt`)

**Post-ship hardening (8 quick tasks, ~30 commits between 2026-04-27 and 2026-04-28 on the same `feat/trz13-multi-po-upload` branch — see `.planning/STATE.md` "Quick Tasks Completed" table):**
- **TRZ-48** (260427-cyf + 260427-m3x) — 9 UI bugs (stat cards, status pills, dynamic Confirm count, expandable error rows, empty-state flash, line-item headers, linked-shipment refs); CRITICAL fix to RPC line-items target (orphan `po_line_items` → canonical `purchase_order_line_items`); shared `StatCard` primitive; PO detail breadcrumb shows `po_number` not UUID
- **TRZ-49** (260427-n79) — verification only (PO↔Shipment M:N schema PASS)
- **TRZ-50** (260427-nf5) — retire old single-PO AI extraction flow (originally "left untouched" by v1.10); Draft status no longer reachable via UI (enum preserved for historical drafts)
- **TRZ-52** (260427-pdv) — RPC additive merge on PO re-upload (semantic change to SAVE-02; partial unique index `idx_pol_unique_lovisa_item_no`)
- **TRZ-55** (260427-nus) — remove upload success screen, redirect to PO list with toast
- **TRZ-56/57/58/59** (260427-oew) — currency code prefix on line item totals; `raw_file_name` persisted via RPC (Option B latest-wins); preview pagination + pinned errors; sticky Cancel/Confirm action bar
- **TRZ-60 + TRZ-61** (260427-swi) — system-owned `revision_number` counter (closes Phase 41 WR-01); per-upload `po_upload_history` table with timeline UI

**Audit findings carried forward as tech debt:** Plan 36-02 (Playwright e2e for UPLD-01/UPLD-06) deferred; Phase 40 4 open warnings; Phase 38 2 latent warnings; 7 of 9 phases lack `VALIDATION.md`. See `.planning/v1.10-MILESTONE-AUDIT.md`.

**Active milestones:**
- v1.8 Password Recovery Token Fix — Phase 31 code complete 2026-04-17; awaiting human UAT + post-deploy dashboard template updates in Dev/QA/Prod
- v1.9 Super Admin Delete User FK Migration — Phase 32 in planning

**Total milestones:** 8 shipped (v1.0, v1.1, v1.2, v1.3, v1.5, v1.6, v1.7, v1.10)
**Total phases:** 41 (33-41 = v1.10) | **Total plans:** 87 (v1.10 added 19/20 plans across 5 days)

**What's built:**
- Shipment tracking with 14-milestone lifecycle, KPIs, risk engine, export
- 3-level hierarchy drill-down (MBL → HBL → Container → PO) with global search
- Document management with upload, version control, and cross-entity linking
- LSP portal with template upload, hierarchy view, and document upload zone
- CSV/Excel template ingestion with validation
- UAT feedback button with GitHub Issue creation and Notion sync
- PO intake module with AI-assisted Excel extraction, PO-shipment linkage, status lifecycle, filtering/search, audit trail, and permission-based access
- Owner-role RLS alignment — `has_permission()` OR clauses on team settings and PO delete policies, verified by pgTAP tests
- **Multi-PO upload (v1.10 + post-ship hardening)**: styled in-memory XLSX template generator (exceljs), Download Template button on PO list (empty + populated states), permission-gated `/purchase-orders/upload` page, atomic parser pipeline (`extractPoRows` → `validateRow` → `groupByPoNumber` → `parsePoUpload`), 2-state preview UI (empty → preview) with PO-grouped table + inline per-row errors + pinned-errors-on-top + 25-per-page pagination + sticky action bar + disabled-Confirm gate; Path C upsert RPC `confirm_po_upload_one` keyed on `(account_id, po_number)` with `SELECT … FOR UPDATE` row lock + system-owned `revision_number` counter + additive line-item merge (skip-if-exists on `lovisa_item_no`) + `raw_file_name` persisted on every upload + `po_upload_history` row recording revision/timestamp/filename/summary; redirect-to-PO-list with toast on confirm

## Context

Shipped v1.0 through v1.7 across 7 milestones, 30 phases, 59 plans.
Tech stack: Next.js 15, Supabase, React 19, Tailwind CSS 4, Turborepo.
Platform: Multi-tenant Makerkit-based with invoice validation, rate cards, task management.
Account types: `lsp` (forwarders) and `shipper` (customers).
Primary customer: Lovisa Holdings.
Dark mode always — use Tailwind semantic classes only.
Database: 7+ tables (shipments, shipment_containers, master_bills, shipment_documents, shipment_eta_history, shipment_audit_log, shipment_po_containers) with RLS.
Storage: shipment-documents private bucket (20MB, PDF/JPG/PNG/TIFF) with account_id path isolation.

## Constraints

- **Tech stack**: Next.js 15 + Supabase + Makerkit patterns (enhanceAction, RLS, @kit/ui components)
- **FCL only**: No LCL support
- **Template only**: No forwarder API integrations — upload via Excel/CSV templates
- **Dual portal**: Must work for both Customer and LSP account types with RLS filtering
- **Existing patterns**: Follow invoice validation page patterns for consistency

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| FCL only for v1 | Simplifies container data model, covers primary use case | ✓ Good |
| Template upload, no API | Reduces complexity, forwarders already use spreadsheets | ✓ Good |
| 14-milestone lifecycle | Matches industry standard ocean freight tracking | ✓ Good |
| M:N PO-Container junction table | Single PO can span multiple containers and vice versa | ✓ Good |
| RLS-based portal split | Customer sees all, LSP sees assigned — no app-level filtering needed | ✓ Good |
| Dashboard role detection in page.tsx | Server-side checks before component selection, clean conditional rendering | ✓ Good |
| pg_dump backup for data cleanup | Free tier doesn't support PITR, pg_dump reliable alternative | ✓ Good |
| Expanded cleanup from 3→7 cards | Audit revealed additional Lovisa-owned duplicates | ✓ Good |
| Buffer status filtering in JS | No vessel_name DB column, filter client-side | ✓ Good |
| canEdit/canEditMilestones server-side | Boolean props avoid client-side RLS calls | ✓ Good |
| Risk engine no-op without config | Defaults created on first settings access, not on creation | ✓ Good |
| MBL as first-class entity | Separate table enables own detail page, RLS, audit trail | ✓ Good |
| Vessel milestones on MBL, not HBL | ETD/ATD/ETA/ATA are vessel-level, inherited down to HBL/Container | ✓ Good |
| Physical milestones on Container | Empty Pickup/Loading/Gate-In are container-specific | ✓ Good |
| Nullable master_bill_id FK | Existing shipments continue working without MBL link | ✓ Good |
| MBL status auto-derived via trigger | DB trigger, not app code — single source of truth | ✓ Good |
| XOR CHECK for polymorphic FK | audit/ETA tables: exactly one of shipment_id/master_bill_id non-null | ✓ Good |
| Batch MBL lookup vs FK JOIN | Avoids PostgREST RLS evaluation error on app_permissions enum | ✓ Good |
| Hierarchy view read-only | Edit via detail pages; reduces UI complexity for LSP portal | ✓ Good |
| Defer TRCK-05 email notifications | Requires email infrastructure not yet in place | — Pending |
| Polymorphic entity linking (entity_id + entity_type) | Simpler than separate nullable FKs, extensible to future entity types | ✓ Good |
| Partial unique index for active docs | DB enforces one active doc per entity+type; supersede-before-insert | ✓ Good |
| Storage RLS with account_id in path | Multi-tenant bucket isolation without filename UUID extraction | ✓ Good |
| Reuse shipments.view/manage permissions | No new enum values needed for document access control | ✓ Good |
| Non-fatal document fetches | Pages always render even if document query fails; empty array fallback | ✓ Good |
| Defer email ingestion to Track 2 | Blocked on Sanjeev's email infra KT | — Pending |
| Denormalized account_id on line_items | Direct RLS without JOIN, matches codebase pattern | ✓ Good |
| Client-side storage upload then server action insert | Keeps file out of server action payload | ✓ Good |
| Label-scanning for PO header extraction | Tolerates minor template variations across Lovisa regions | ✓ Good |
| Confidence re-derived at render time | No confidence stored in DB — LOV prefix + completeness heuristic | ✓ Good |
| M:N junction table for PO-shipment links | Single PO can link to multiple shipments (split containers) | ✓ Good |
| Append-only audit log (select+insert only) | No update/delete grants; non-fatal insert so status update succeeds | ✓ Good |
| PO-only search for v1.6 (no supplier) | PurchaseOrderListItem lacks supplier field; deferred | — Pending |
| Permission-based upload check (has_permission RPC) | Aligns with formal permission model, not role name strings | ✓ Good |
| Environment gating via NEXT_PUBLIC_SENTRY_ENVIRONMENT | Reuses existing env var, no new config needed | ✓ Good |
| Props-based user data for FeedbackButton | Avoids workspace hook context-specificity constraint | ✓ Good |
| Native fetch over Octokit for GitHub API | No new dependency, single service file | ✓ Good |
| GitHub Action with actions/github-script@v7 | Self-contained workflow, no Notion SDK needed | ✓ Good |
| Schema-first workflow with hand-written migration | Schema files as source of truth, migration via DROP+CREATE | ✓ Good |
| Single migration for all 3 RLS policy changes | Atomic deployment, all-or-nothing | ✓ Good |
| Additive has_permission() OR clause pattern | Expands owner-role access without reducing primary-owner access | ✓ Good |
| Session variables for pgTAP cross-role test state | set_config/current_setting avoids temp table permission issues | ✓ Good |
| Multi-PO upload via flat row template (TRZ-13) | Same flow handles 1 to 100 POs; eliminates per-PO friction | ✓ Good |
| Parser split into 3 atomic functions (extract → validate → group) | 30-min rule per phase; each step independently testable | ✓ Good |
| Reuse TRZ-20 shipment date parser for PO upload | Same date format variants; avoid duplicated utility | ✓ Good (extracted to shared `parseTemplateDate`; rate-card refactored to consume) |
| `po_type = 'local_pick'` default on multi-PO upload | Template doesn't capture po_type; user can edit in review UI later | ✓ Good (default applies on INSERT only; UPDATE preserves manual edits) |
| Full-replace strategy for line items on PO upsert | Simpler than diff/merge; matches user's "re-upload as truth" mental model | ✓ Good |
| Path C SELECT-then-INSERT-or-UPDATE with `coalesce(revision,'')` instead of `ON CONFLICT` | Postgres treats NULL as distinct in unique constraints; `ON CONFLICT (account_id, po_number)` would have inserted duplicates for null-revision re-uploads | ✓ Good (override applied & documented in Phase 41 verification) |
| Single-source-of-truth `PO_TEMPLATE_COLUMNS` config consumed by 6 phases | Eliminates column drift across template generator, parser, validator, grouper, review grid, save action | ✓ Good |
| In-memory XLSX template generation via exceljs (no static asset) | Template stays in lockstep with `PO_TEMPLATE_COLUMNS`; no risk of file/code drift | ✓ Good |

---
## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd:transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd:complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-05-01 — v1.12 milestone started (Phase 43, ENH-ST-002 PO Optional on Shipment Upload). Replaces shipment-upload hard-reject behavior with graceful Unmatched/No PO states + mapping view + auto-link on PO batch upload. Builds on Phase 42 (v1.11) infrastructure (po_shipment_links table, normalize_po_number helper, auto-link trigger). Target deadline: Tue 5 May 2026 (MEL) / Mon 4 May 2026 (CDT). Spec at `.planning/GSD_ENH-ST-002_PO_Optional.md`.*

*Previously: 2026-04-28 after v1.10 milestone audit (`tech_debt`) and PROJECT.md refresh for post-ship evolution. Original v1.10 close note retained for historical record:*

> *2026-04-27 — v1.10 milestone close: TRZ-13 Multi-PO Upload shipped 2026-04-26 across 9 phases (33-41) and 19/20 plans in 5 days. Plan 36-02 (Playwright e2e) deferred post-go-live. All 15 v1.10 requirements (TPLT-01..03, UPLD-01..08, SAVE-01..04) moved to Validated. One implementation override on SAVE-01 — Path C SELECT-then-INSERT-or-UPDATE with `coalesce(revision,'')` normalization instead of `ON CONFLICT`, documented in `41-VERIFICATION.md` (Postgres treats NULL as distinct in unique constraints). Archives at `.planning/milestones/v1.10-ROADMAP.md` and `v1.10-REQUIREMENTS.md`.*

*Post-ship updates 2026-04-28 reflect 8 quick tasks (~30 commits) hardening the original ship: TRZ-48 (CRITICAL line-items RPC fix + 9 UI bugs), TRZ-49 (verification only), TRZ-50 (retire old single-PO AI flow), TRZ-52 (additive merge — inverts SAVE-02 semantics), TRZ-55 (remove success screen), TRZ-56/57/58/59 (currency, filename, pagination, sticky bar), TRZ-60+61 (system-owned revision counter + per-upload history). SAVE-01/SAVE-02/SAVE-03 lines updated to reflect evolved contracts; original phrasing kept in parentheticals for traceability. Audit at `.planning/v1.10-MILESTONE-AUDIT.md`.*