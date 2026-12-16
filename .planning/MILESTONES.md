# Milestones

## v1.10 TRZ-13 Multi-PO Upload (Shipped: 2026-04-26)

**Phases:** 33-41 | **Plans:** 19/20 (Plan 36-02 deferred) | **Timeline:** 5 days (2026-04-22 → 2026-04-26)
**Git range:** `6b9506bb..dc931344` | **Code:** 31 files, +5,756 / -144 (apps/web)
**Commits:** ~160 | **Branch:** `feat/trz13-multi-po-upload`

**Delivered:** Multi-PO Excel upload flow that replaces single-PO vertical intake with a flat row-based template. Property team users at Lovisa can now bulk-upload purchase orders by downloading a styled Excel template, dropping the file at `/purchase-orders/upload`, reviewing a PO-grouped preview with inline per-row errors, and confirming a save that upserts headers and full-replaces line items per PO. The existing single-PO upload flow stays untouched.

**Key accomplishments:**

1. Single-source-of-truth `PO_TEMPLATE_COLUMNS` config (Phase 33) consumed by 6 downstream phases — eliminates column drift across template generator, parser, validator, grouper, review grid, and save action
2. In-memory styled `PO_Upload_Template_v1.xlsx` template generator (Phase 34) using exceljs — yellow/green/grey cell fills, Total formula pre-fill, Instructions + Legend sheets; verified open-without-error in Excel and Numbers
3. 3-state upload UX (Phases 36, 40, 41) — empty dropzone → preview grid grouped by PO Number with inline per-row errors → confirmed state with X created / Y updated / Z errors and "View Purchase Orders" link
4. Atomic 3-step parser (Phases 37–39) — `extractPoRows` → `validateRow` → `groupByPoNumber` composed via `parsePoUpload()` server action; conflicting headers detected at group time
5. Date parser extracted to shared `apps/web/lib/utils/date-parse.ts` (Phase 38-01) — reused TRZ-20 logic; rate-card upload refactored to consume shared parser without behavioral change (Phase 38-02)
6. Path C upsert (Phase 41) — SELECT-then-INSERT-or-UPDATE with `coalesce(revision,'')` normalization; correctly handles NULL-revision duplicates that `ON CONFLICT` would have miscoded; line items full-replaced per PO; `po_type='local_pick'` defaults on INSERT only, preserving manual edits on UPDATE

**Tech Debt (accepted):**

- Plan 36-02 deferred — Playwright e2e for UPLD-01/UPLD-06 not implemented; manual UAT covers (recorded in `36-VALIDATION.md`)
- Phase 35 UAT script never formally executed — verification doc returned PASS via structural checks; checkboxes reconciled at milestone close
- Phase 38 rate-card regression UAT deferred by user — primary contract covered by 46-test vitest
- One implementation override on SAVE-01 — Path C upsert instead of `ON CONFLICT`, documented in `41-VERIFICATION.md` (NULL-revision distinct-rows constraint)

**Archives:** `.planning/milestones/v1.10-ROADMAP.md`, `v1.10-REQUIREMENTS.md`

---

## v1.7 Owner Role Permissions (Shipped: 2026-04-12)

**Phases:** 30 | **Plans:** 2 | **Tasks:** 4 | **Timeline:** 1 day (2026-04-11 → 2026-04-12)
**Git range:** `e83f7204..f1087e16` | **Code:** 6 files, +3,040 / -799
**Commits:** 12

**Delivered:** Owner-role RLS alignment — additive `has_permission()` OR clauses on 3 RLS policies so owner-role users can edit team settings and delete Purchase Orders, verified by pgTAP tests and manual UAT.

**Key accomplishments:**

1. Updated `accounts_self_update` RLS policy with `has_permission('settings.manage')` OR clause for owner-role team settings access
2. Updated `purchase_orders_delete` and `po_line_items_delete` RLS policies with `has_permission('purchase_orders.manage')` OR clause
3. pgTAP test suite with 10 assertions covering PERM-01..04 + protect trigger contract (D-04)
4. Manual UAT verified — owner-role user confirmed working in production UI

**Tech Debt (accepted):**

- OBS-01: PERM-04 negative tests use `lives_ok` — cannot distinguish 0-rows from actual block (Low)
- OBS-02: PO delete policies inline permission logic instead of calling helper (Low)
- OBS-03: Unqualified `::app_permissions` cast in PO helpers — pre-existing, workaround in test (Low)
- OBS-04: `kit.protect_account_fields()` NULL email bypass — pre-existing, documented (Medium)
- OBS-05: No delete-entire-PO UI server action found by static search — UAT approved (Info)

**Archives:** `.planning/milestones/v1.7-ROADMAP.md`, `v1.7-REQUIREMENTS.md`, `v1.7-MILESTONE-AUDIT.md`

---

## v1.6 PO Intake Module (Shipped: 2026-03-30)

**Phases:** 24-29 | **Plans:** 11 | **Tasks:** 18 | **Timeline:** 3 days (2026-03-28 → 2026-03-30)
**Git range:** `90cf475b..4fd46188` | **Code:** 80 files, +15,725 / -760
**Commits:** ~63

**Delivered:** PO intake module enabling Lovisa's Property team to upload purchase orders via Excel with AI-assisted extraction, creating PO records that link to shipment creation through autocomplete and junction tables.

**Key accomplishments:**

1. PO data model — purchase_orders + line_items tables with RLS, storage bucket, and basic list UI
2. AI-assisted Excel extraction with SheetJS parsing, confidence scoring, and review/confirm screen
3. PO-Shipment linkage with autocomplete combobox, junction table, and detail page linked shipments panel
4. Full PO lifecycle management — status transitions (Draft → Active → Shipped → Closed), filtering, search, and audit trail
5. Permission seeding for non-owner access — 13 permission rows across 9 roles
6. Link/unlink bugfix (real DB id) and permission-based upload gating (has_permission RPC)

**Tech Debt (accepted):**

- 7x `as any` casts in po-queries.ts and po-actions.ts (pre-typegen workaround)
- `UploadPurchaseOrderSchema` dead code in po-schemas.ts
- `checkDuplicatePo` dead code in shipment-mutations.ts
- `updatePoStatusAction` doesn't revalidate detail page path
- Non-fatal audit log insert (deliberate design — acceptable trade-off)
- Nyquist VALIDATION.md files missing for all 6 phases

**Archives:** `.planning/milestones/v1.6-ROADMAP.md`, `v1.6-REQUIREMENTS.md`, `v1.6-MILESTONE-AUDIT.md`

---

## v1.5 UAT In-App Feedback Button (Shipped: 2026-03-27)

**Phases:** 20-23 | **Plans:** 4 | **Tasks:** 8 | **Timeline:** 2 days (2026-03-26 → 2026-03-27)
**Git range:** `42a78d41..9106e13d` | **Code:** 29 files, +3,404 / -21
**Commits:** 34

**Delivered:** In-app UAT feedback button enabling testers to report issues directly from the app, creating GitHub Issues that auto-sync to Notion Tasks for triage.

**Key accomplishments:**

1. Floating "Report Issue" button with environment gating — visible in dev/qa, no DOM in production
2. Feedback modal with auto-captured session context (URL, name, email) and structured form
3. Server-side GitHub Issue creation with native fetch, structured labels, and markdown body
4. GitHub Action syncing uat-feedback issues to Notion Tasks DB with label-driven property mapping
5. Error resilience polish — modal stays open on failure, env var validation guard

**Tech Debt (accepted):**

- Hardcoded Notion Assignee user ID (300d872b-...) — if Notion user ID changes, sync silently breaks
- Schema design pivot: environment field removed from SubmitFeedbackSchema; service reads process.env directly
- Nyquist VALIDATION.md files missing for all 4 phases

**Archives:** `.planning/milestones/v1.5-ROADMAP.md`, `v1.5-REQUIREMENTS.md`, `v1.5-MILESTONE-AUDIT.md`

---

## v1.3 R2 Document Management (Shipped: 2026-03-11)

**Phases:** 14-19 | **Plans:** 11 | **Timeline:** 2 days (2026-03-10 → 2026-03-11)
**Git range:** `9590c7a5..41f65417` | **Code:** 56 files, +8,419 / -619
**Commits:** ~47

**Delivered:** Document upload, storage, and version control for HBL and Container entities with LSP portal upload zone.

**Key accomplishments:**

1. Document schema with polymorphic entity linking — shipment_documents table with HBL/Container FK, 3 enums, version control, and 4 RLS policies
2. Private storage bucket with multi-tenant isolation — 20MB limit, PDF/JPG/PNG/TIFF, storage RLS validating account_id in path
3. Upload with atomic version supersession — Server actions for upload/download with supersede-before-insert and rollback chain
4. HBL detail documents section — Collapsible section with type accordion, version history, drag-and-drop upload modal with pre-flight warnings
5. Container detail with parent HBL cross-link — Container documents + read-only parent HBL documents in two independent sections
6. LSP portal document upload zone — Two-step entity selector (HBL → Container) wired into shipment dashboard

**Tech Debt (accepted):**

- revalidatePath scope does not cover detail page paths (non-breaking, router.refresh() handles it)
- document-actions.ts implements queries inline instead of reusing document-queries.ts
- Pre-existing: 1921 lint issues and rate-validation.service.ts typecheck error predate v1.3
- Nyquist VALIDATION.md files missing for all 6 phases

**Archives:** `.planning/milestones/v1.3-ROADMAP.md`, `v1.3-REQUIREMENTS.md`, `v1.3-MILESTONE-AUDIT.md`

---

## v1.2 R1 Hierarchy Drill-Down (Shipped: 2026-03-08)

**Phases completed:** 8 phases, 12 plans
**Timeline:** 3 days (2026-03-06 to 2026-03-08)
**Commits:** ~94

**Key accomplishments:**

1. master_bills table as first-class entity with vessel milestones, auto-status derivation, and XOR audit constraints
2. MBL detail page with vessel timeline stepper, linked HBLs table, and containers summary
3. Container detail page with 3-phase milestone stepper (physical editable + MBL/HBL inherited read-only)
4. Global hierarchy search across MBL/HBL/Container/PO with type-ahead dropdown and entity badges
5. Enhanced HBL detail with parent MBL link, hierarchy breadcrumb, and milestone inheritance annotations
6. LSP hierarchy view with MBL-grouped cards, 7-dot milestone progress bars, and at-risk highlighting

**Tech Debt (accepted):**

- 6 orphaned server exports ready for future MBL edit UI
- console.error instead of structured logger in mbl-mutations.ts
- Pre-existing typecheck errors in rate-validation.service.ts (4 TS2339)

**Archives:** `.planning/milestones/v1.1-ROADMAP.md`, `.planning/milestones/v1.1-REQUIREMENTS.md`

---

## v1.1 Rate Cards Production Cleanup (Shipped: 2026-03-04)

**Phases:** 6-7 | **Plans:** 3 | **Timeline:** 2 days (2026-03-03 → 2026-03-04)
**Git range:** `d2f68301..1d8ddac6` | **Code:** 4 files, 61 ins, 56 del

**Delivered:** Production-ready dashboard routing and clean rate card data for Lovisa customer delivery.

**Key accomplishments:**

1. Restored role-based dashboard routing — Partner/Vendor/Customer/Freight dashboards render by user role
2. Replaced hardcoded recentActivity stub with real Supabase query on rate_cards table
3. Cleaned 7 duplicate/outlier rate cards from production database with transaction safety
4. Rate Comparison corrected from distorted 97% to accurate ~4% Avg. Savings

**Known Tech Debt:**

- vendor-dashboard.tsx: hardcoded performance metrics (not sourced from DB)
- customer-dashboard-client.tsx: Cost Savings card shows placeholder
- 4 debug console.log calls in check-customer-status.ts and check-vendor-status.ts

**Archive:** `.planning/milestones/v1.1-ROADMAP.md`, `v1.1-REQUIREMENTS.md`, `v1.1-MILESTONE-AUDIT.md`

---

## v1.0 Shipment Tracking Module (Shipped: 2026-03-06)

**Phases completed:** 5 phases, 16 plans
**Timeline:** 7 days (2026-02-25 to 2026-03-03)
**Commits:** ~67

**Key accomplishments:**

1. Shipment list page with KPI cards, phase tabs, search, and filtering (6 plans)
2. Shipment detail page with milestone timeline, containers, audit log, and ETA history (2 plans)
3. CSV/Excel template upload with validation preview and bulk import (3 plans)
4. Risk engine with lead time benchmarks and automatic at-risk/delayed flagging (3 plans)
5. CSV/XLSX export with server-side generation
6. Edit shipment dialog with role-based access control

**Known Gaps:**

- TRCK-05: Email notifications — explicitly deferred before planning
- Minor: revalidatePath missing for shipment list after milestone override (cache staleness)

**Archives:** `.planning/milestones/v1.0-ROADMAP.md`, `.planning/milestones/v1.0-REQUIREMENTS.md`
