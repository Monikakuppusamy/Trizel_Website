# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v1.10 — TRZ-13 Multi-PO Upload

**Shipped:** 2026-04-26 (archived 2026-04-27)
**Phases:** 9 (33-41) | **Plans:** 19/20 | **Timeline:** 5 days (2026-04-22 → 2026-04-26)
**Git range:** `6b9506bb..dc931344` | **Code:** 31 source files, +5,756 / -144 LOC | **Commits:** ~160

### What Was Built
- Single-source-of-truth `PO_TEMPLATE_COLUMNS` config (Phase 33) consumed by 6 downstream phases
- In-memory styled `PO_Upload_Template_v1.xlsx` generator using exceljs with yellow/green/grey cell fills, Total formula, Instructions + Legend sheets (Phase 34)
- "Download Template" button on PO list page in both empty + populated states, OUTSIDE permission guards (Phase 35)
- Permission-gated `/purchase-orders/upload` page with 3-state container (empty | preview | confirmed) (Phase 36)
- Atomic 3-step parser: `extractPoRows` → `validateRow` → `groupByPoNumber` composed via `parsePoUpload()` (Phases 37–39)
- Shared template-date parser `apps/web/lib/utils/date-parse.ts` extracted from rate-card; rate-card refactored to consume it (Phase 38-01/02)
- Review grid UI with PO-grouped table, auto-expanded inline error sub-rows, disabled-Confirm gate on errors, Cancel reset, "No POs found" branch (Phase 40)
- Path C upsert RPC `confirm_po_upload_one` with NULL-revision normalization, full-replace line items, `po_type` preservation on UPDATE, confirmed state with X/Y/Z counts + View Purchase Orders link (Phase 41)

### What Worked
- **30-min rule held** — 9 phases in 5 days, each phase a clean atomic merge unit
- **Single-source-of-truth config (Phase 33) eliminated drift** across the 6 downstream phases that read it; zero column-mapping bugs
- **Atomic parser split (extract → validate → group)** — each step independently testable with vitest (8 + 46 + 37 = 91 unit tests across phases 37/38/39)
- **Shared date-parser extraction during Phase 38** — 38-02 was a pure refactor; rate-card tests stayed green
- **Path C upsert override caught early** — `41-CONTEXT.md` documented NULL-revision distinct-rows constraint before execution; `ON CONFLICT` was rejected at planning, not after a production duplicate
- **Reviewer-driven feedback loop on Phase 41** — verifier returned `human_needed`, UAT script published in `41-HUMAN-UAT.md`, all 6 items passed in one session

### What Was Inefficient
- **Phase 36 Plan 02 (Playwright e2e) deferred post-go-live** — UPLD-01/UPLD-06 lack automated regression coverage; relies on manual UAT
- **Phase 35 UAT script never formally executed** — verification doc returned PASS via grep + structural checks, but the UAT scenarios stayed at `[pending]` until milestone close
- **Phase 40 verification frontmatter wasn't bumped to `passed` after UAT** — stale `human_needed` status surfaced in milestone-close audit; reconciled at close
- **Requirements checkboxes lagged behind shipped phases** — only TPLT-01 was checked off as phases shipped; the other 14 reqs were satisfied but not ticked until milestone close
- **REQUIREMENTS.md held three concurrent in-flight milestones** (v1.8 + v1.9 + v1.10) — milestone-close needed manual section extraction since the standard "delete REQUIREMENTS.md" assumption didn't apply
- **`gsd-sdk milestone.complete` CLI is buggy** — passes empty args to `phasesArchive` causing `version required for phases archive` error; archival completed manually

### Patterns Established
- **Override-via-CONTEXT pattern**: Document deliberate divergences from must-haves in `<phase>-CONTEXT.md` before execution; verifier surfaces them as `overrides_applied` rather than gaps
- **Multi-milestone REQUIREMENTS.md handling**: Archive only the closing milestone's section; trim the file in place; preserve in-flight sections for their own future close
- **Deferred-plan pattern**: Capture in `<phase>-VALIDATION.md` with reconstruction note + status: partial / nyquist_compliant: false; surfaces in audit as known tech debt
- **Dropping the v1.10 entries from the Progress table to a single roll-up row** — keeps ROADMAP.md constant-size; full details live in milestone archive
- **Atomic parser-pipeline pattern**: 3 phases (extract / validate / group) + 1 composition function — composition phase has no `'use server'` and no try/catch; UI-boundary phase owns server-action wrapping

### Key Lessons
1. **Single-source-of-truth config phase first** when 6+ downstream consumers will read structural data — eliminates drift bugs that would have eaten hours during integration
2. **Document upsert NULL semantics in CONTEXT before planning** — Postgres-NULL-distinct gotcha would have shipped a production duplicate-rows bug if `ON CONFLICT` were taken at face value
3. **Bump verification frontmatter status the same session UAT passes** — stale `human_needed` causes false-positive audit signals at milestone close
4. **Requirements checkboxes are easier to maintain when ticked at phase merge time, not at milestone close** — reconciliation took 30 min that wasn't strictly necessary
5. **Multi-milestone-in-flight branches require nuanced REQUIREMENTS handling** — the "one file per milestone, archive + delete" assumption breaks when v1.8/v1.9/v1.10 are concurrent
6. **The 30-min phase rule scales** — even on a 9-phase milestone, atomic phases preserved velocity and made each PR reviewable in isolation

### Cost Observations
- Timeline: 5 days end-to-end, ~3.5h spec budget per `GSD_TRZ13_MultiPO_Upload.md` rev 2 (actual was higher due to Phase 41 RPC migration + override + verifier loop)
- Code volume: 5,756 LOC added in 31 source files (apps/web only); 23,414 LOC of planning artifacts in 109 files
- Notable: parser/save split into 5 phases (37/38/39/41/41-05) ate the lion's share of LOC; UI phases (35/36/40) were comparatively light

---

## Milestone: v1.7 — Owner Role Permissions

**Shipped:** 2026-04-12
**Phases:** 1 | **Plans:** 2

### What Was Built
- Additive `has_permission()` OR clauses on `accounts_self_update`, `purchase_orders_delete`, and `po_line_items_delete` RLS policies
- pgTAP test suite with 10 assertions covering PERM-01..04 + protect trigger contract (D-04)
- Migration applied to local and remote databases, manual UAT verified

### What Worked
- Smallest milestone yet (1 phase, 2 plans) — completed in under 2 hours of execution time
- Research phase (gap analysis) done before milestone creation identified exactly which policies needed changes — zero scope discovery during execution
- Schema-first workflow with hand-written migration (DROP+CREATE) was clean and predictable
- pgTAP test infrastructure established — session variable pattern for cross-role testing is reusable

### What Was Inefficient
- `roadmap analyze` tool reported 0/2 plans and `no_directory` status despite phase directory existing with completed summaries — tool/disk state mismatch
- Pre-existing issues (OBS-03 unqualified app_permissions, OBS-04 NULL email bypass) required workarounds in test code but couldn't be fixed in-scope
- Nyquist VALIDATION.md still missing — consistent pattern across all milestones

### Patterns Established
- `has_permission()` OR `is_account_owner()` pattern for destructive RLS policies — additive expansion without reducing primary-owner access
- pgTAP cross-role testing: `set_config('test.xxx', value, true)` for state shared across role switches
- Protect trigger testing: set non-NULL values before testing `<>` guard to avoid NULL comparison bypass

### Key Lessons
1. Research-first milestones (gap analysis before scoping) produce surgically precise scope — zero wasted effort
2. pgTAP session variables are the right pattern for cross-role test state — temp tables have permission issues
3. Pre-existing code issues should be catalogued but not fixed in-scope — keeps milestones focused

### Cost Observations
- Sessions: ~4 (discuss, plan, execute x2 plans, audit)
- Notable: Fastest milestone by execution time — 34 min total across 2 plans

---

## Milestone: v1.6 — PO Intake Module

**Shipped:** 2026-03-30
**Phases:** 6 | **Plans:** 11

### What Was Built
- purchase_orders + purchase_order_line_items tables with RLS, storage bucket, and PO list page with upload dialog
- AI-assisted Excel extraction using SheetJS cell-mapping with confidence scoring and review/confirm screen
- PO-Shipment linkage via junction table with autocomplete combobox and linked shipments panel on PO detail
- Status lifecycle (Draft → Active → Shipped → Closed) with transition validation, po_audit_log table, and audit trail UI
- PO filtering/search with URL-persisted state, line items grouped by section
- Permission seeding (13 rows across 9 roles) and bugfix for link/unlink without refresh

### What Worked
- 6 phases in 3 days with 11 plans — steady velocity despite complex cross-module integration
- Audit-then-gap-closure pattern (Phases 28-29) proved effective again — caught 4 real issues (permission seeding, fake link_id, search placeholder, canUpload role check)
- Denormalized account_id on line_items simplified RLS without JOINs — consistent with existing codebase pattern
- Label-scanning extraction approach handled Lovisa template variations without brittle cell address mapping
- Confidence re-derivation at render time (no DB persistence) kept schema simple while providing visual feedback

### What Was Inefficient
- 7x `as any` casts accumulated across phases 24-27 as pre-typegen workaround — should run typegen after each migration
- SUMMARY.md one-liner fields broken again — auto-extraction tooling produced garbage (same issue as v1.5)
- Dead code left behind: `UploadPurchaseOrderSchema` and `checkDuplicatePo` from early design pivots
- `updatePoStatusAction` missing revalidatePath for detail page — caught in audit, not during execution
- crypto.randomUUID() workaround for link_id in Phase 26 required Phase 29 fix — should have returned real DB id from the start

### Patterns Established
- Client-side storage upload + server action DB insert (file never hits server action payload)
- Append-only audit log with non-fatal insert (status change succeeds even if audit write fails)
- Permission-based UI gating via RPC `has_permission` instead of role name string checks
- URL-persisted filter state with router.replace and scroll:false

### Key Lessons
1. Run `pnpm supabase:web:typegen` after each migration to avoid accumulating `as any` casts
2. Temporary workarounds (fake UUIDs, role string checks) become tech debt that requires gap closure phases — prefer correct implementation upfront
3. Permission seeding is easily forgotten when adding new tables — add to standard checklist
4. SUMMARY.md one-liner extraction is still broken — write accomplishments manually in summary frontmatter

### Cost Observations
- Sessions: ~10 (discuss, research, plan, execute x6 phases, audit, gap closure x2)
- Notable: 11 plans in 3 days; gap closure phases (28-29) were both single-plan and fast to execute

---

## Milestone: v1.5 — UAT In-App Feedback Button

**Shipped:** 2026-03-27
**Phases:** 4 | **Plans:** 4

### What Was Built
- Floating "Report Issue" button with environment gating (dev/qa only, no DOM in production)
- Feedback modal with auto-captured session context (URL, name, email) and structured form (Title, Type, Priority, Description)
- Server-side GitHub Issue creation via native fetch with structured labels and markdown body
- GitHub Action workflow syncing uat-feedback issues to Notion Tasks DB with label-driven property mapping
- Error resilience: modal stays open on failure, env var validation guard

### What Worked
- End-to-end feature in 2 days across 4 phases — smallest milestone yet but cleanest execution
- Re-audit after gap closure confirmed all 12 requirements satisfied across 3 independent sources
- Phase 23 (gap closure) was minimal and surgical — fixed exactly 2 integration gaps and 2 metadata issues
- Environment gating via existing NEXT_PUBLIC_SENTRY_ENVIRONMENT avoided new config complexity
- Label-driven Notion property mapping made GitHub → Notion sync self-contained in one YAML file

### What Was Inefficient
- SUMMARY.md one-liner fields were empty/wrong in 3 of 4 phases — auto-extraction tooling couldn't pull accomplishments
- Nyquist VALIDATION.md files missing for all 4 phases (consistent pattern across all milestones)
- Initial audit found 2 integration gaps (modal error UX, env var validation) that should have been caught during Phase 20/21 execution

### Patterns Established
- Environment-gated UI component pattern: check env var early, return null for production
- Props-based user data injection (avoiding workspace hook context-specificity)
- toast.promise with try/catch for modal state preservation on error
- GitHub Action with actions/github-script@v7 + native fetch for external API calls

### Key Lessons
1. Gap closure phases (Phase 23) validate that audit-before-archive is worth the effort — caught real UX issues
2. SUMMARY.md one-liner field should be written by the executor, not left for tooling to extract
3. Native fetch over SDK (Octokit, Notion SDK) is a good default for single-endpoint integrations
4. Cross-phase label contracts (Phase 21 labels → Phase 22 matching) need explicit documentation

### Cost Observations
- Sessions: ~6 (discuss, plan, execute x4 phases, audit, gap closure)
- Notable: 4 plans in 2 days — fastest per-plan velocity, enabled by self-contained scope and no DB schema work

---

## Milestone: v1.3 — R2 Document Management

**Shipped:** 2026-03-11
**Phases:** 6 | **Plans:** 11

### What Was Built
- shipment_documents table with polymorphic entity linking, version control, soft delete, and 4 RLS policies
- Private storage bucket (20MB, PDF/JPG/PNG/TIFF) with account_id path-based multi-tenant isolation
- Upload server actions with atomic version supersession, rollback chain, and signed URL downloads
- Collapsible documents section on HBL detail with type accordion, version history, and drag-and-drop upload modal
- Container detail with own documents + read-only parent HBL documents cross-link
- LSP portal document upload zone with two-step entity selector (HBL → Container)
- Seed data with version history example (BL v1 superseded → v2 active)

### What Worked
- 6 phases in 2 days — tight requirements from questioning phase kept execution fast
- Polymorphic FK pattern (entity_id + entity_type) proved clean and extensible
- Partial unique index enforced version control at DB level, preventing application-level race conditions
- Non-fatal document fetches (empty array fallback) kept pages resilient during development
- Component reuse across HBL/Container/LSP (DocumentsSection, UploadDocumentModal) reduced total plan count

### What Was Inefficient
- SUMMARY frontmatter requirements_completed fields were inconsistently populated across plans
- STATE.md accumulated context wasn't cleaned up as phases progressed (still showed Phase 14 as current)
- HBLI-05 checkbox left unchecked in REQUIREMENTS.md despite being verified — audit caught this
- Nyquist VALIDATION.md files missing for all 6 phases — skipped during fast execution

### Patterns Established
- Storage bucket RLS: account_id as first path segment for multi-tenant isolation (different from filename UUID approach)
- Supersede-before-insert: UPDATE old → INSERT new ordering for partial unique index compliance
- canUpload boolean prop for reusable upload-or-readonly document sections
- Two-phase parallel fetch: dependent query first, then parallel batch for remaining data

### Key Lessons
1. Component reuse planning pays off — designing DocumentsSection/UploadDocumentModal for reuse in Phase 16 saved significant work in Phases 17 and 18
2. Pre-flight check pattern (checkDocumentExistsAction) improves UX by warning before overwrite, not after
3. Nyquist validation should be run during execution, not deferred — 6 missing VALIDATION.md files is a documentation gap

### Cost Observations
- Sessions: ~8 (research, plan, execute x6 phases)
- Notable: 11 plans in 2 days is the fastest milestone velocity yet — mature patterns from v1.0-v1.2 accelerated execution

---

## Milestone: v1.1 — Rate Cards Production Cleanup

**Shipped:** 2026-03-04
**Phases:** 2 | **Plans:** 3

### What Was Built
- Role-based dashboard routing restored (Partner/Vendor/Customer/Freight views)
- Real Supabase queries replacing hardcoded stubs in CustomerDashboard
- Production rate card data cleaned — 7 duplicate/outlier cards removed

### What Worked
- Small, focused milestone with clear deadline (March 7 delivery) kept scope tight
- Database data cleanup executed safely with pg_dump backup and transaction-safe deletes
- Milestone audit caught the DATA-01 verification gap before archival

### What Was Inefficient
- Phase 7 verification scored 0/5 automated — all required human DB/UI access, creating a verification bottleneck
- Debug console.logs left in production code from Phase 6 development — should clean as part of plan, not defer as tech debt
- ROADMAP.md showed Phase 7 as "0/1 Not started" even after execution — state tracking lagged behind actual work

### Patterns Established
- Production data cleanup pattern: pg_dump backup → audit query → transaction delete with FK handling → UI verification
- Self-referencing FK handling: NULL foreign keys before cascade delete

### Key Lessons
1. Database-only phases need a different verification approach — can't rely on code-level automated checks
2. Keep debug logging cleanup in the same plan as the feature work, not as separate tech debt

### Cost Observations
- Sessions: ~4 (context, plan, execute, verify per phase)
- Notable: v1.1 completed in 2 days — tight scope and clear requirements enabled fast turnaround

## Milestone: v1.0 — Shipment Tracking Module

**Shipped:** 2026-03-06
**Phases:** 5 | **Plans:** 16

### What Was Built
- Shipment list page with KPI cards, phase tabs, search, and filtering
- Shipment detail page with milestone timeline, containers, audit log, and ETA history
- CSV/Excel template upload with validation preview and bulk import
- Risk engine with lead time benchmarks and at-risk/delayed auto-flagging
- CSV/XLSX export with server-side generation
- Edit shipment dialog with role-based access control
- 9 quick-fix tasks for bugs found during development

### What Worked
- Wave-based parallel plan execution kept phases moving fast (7 days total)
- Server-side permission booleans (canEdit, canEditMilestones) as props avoided client-side RLS complexity
- Promise.all for parallel data fetching across KPI queries and detail page loads
- Phase 5 gap-closure phase effectively addressed audit findings

### What Was Inefficient
- STATE.md accumulated too many per-plan decisions — became noisy and stale
- ROADMAP.md progress table fell out of sync with actual disk state (Phase 2/3 not marked complete)
- 9 quick-fix tasks suggest Phase 1 plans could have been more thorough on edge cases
- Phase 02-02 took 207 units — outlier suggesting scope underestimation

### Patterns Established
- `enhanceAction` + Zod schema for all server actions
- Server-side role check → boolean prop pattern for permission gating
- `limit+1` rows for hasMore detection (avoids count query)
- Buffer status filtering in JS when no DB column exists
- `dateStr + 'T00:00:00'` for timezone-safe date parsing

### Key Lessons
1. Audit before milestone completion catches real gaps — Phase 5 was created from audit findings
2. Email notifications (TRCK-05) should be scoped separately — requires infrastructure not in place
3. Quick tasks are a good escape hatch but high count signals planning gaps

### Cost Observations
- Model mix: Primarily sonnet for execution, opus for planning/orchestration
- Notable: 16 plans across 5 phases in ~7 days is efficient for a full module

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Phases | Plans | Key Change |
|-----------|--------|-------|------------|
| v1.0 | 5 | 16 | Initial build, established all core patterns |
| v1.1 | 2 | 3 | First maintenance milestone, established data cleanup pattern |
| v1.2 | 6 | 12 | Hierarchy drill-down, MBL first-class entity, global search |
| v1.3 | 6 | 11 | Document management, component reuse across 3 portals, fastest velocity |
| v1.5 | 4 | 4 | UAT feedback, cleanest execution, cross-system integration (GitHub + Notion) |
| v1.6 | 6 | 11 | PO intake module, AI extraction, cross-module linkage, gap closure pattern refined |
| v1.7 | 1 | 2 | Owner-role RLS alignment, pgTAP test infrastructure, research-first scoping |

### Top Lessons (Verified Across Milestones)

1. Tight scope with clear requirements enables fast delivery (v1.1, v1.3, v1.5, v1.6)
2. Database-only work needs explicit verification strategies different from code-change phases (v1.1)
3. Component reuse across portals (Customer/LSP) should be designed in the first UI phase (v1.2, v1.3)
4. Audit before milestone completion catches real gaps — essential quality gate (v1.0, v1.1, v1.3, v1.5, v1.6)
5. SUMMARY.md frontmatter fields must be populated during execution, not deferred (v1.3, v1.5, v1.6)
6. Run typegen after each migration to avoid accumulating `as any` casts (v1.6)
7. Permission seeding for new tables should be a standard checklist item (v1.6)
8. Research-first scoping (gap analysis before milestone) produces surgical scope with zero wasted effort (v1.7)
9. pgTAP session variables (`set_config`) are the right pattern for cross-role test state (v1.7)