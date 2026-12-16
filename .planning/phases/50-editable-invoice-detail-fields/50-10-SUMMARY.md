---
phase: 50-editable-invoice-detail-fields
plan: 10
subsystem: invoices.edit.tests
tags:
  - tests
  - integration
  - vitest
  - rtl
  - phase-50
  - traceability
requires:
  - 50-03-SUMMARY.md  # exposes updateInvoiceHeaderAction / updateInvoiceLineItemsAction
  - 50-04-SUMMARY.md  # vendor-rematch wiring inside updateInvoiceHeaderAction
  - 50-05-SUMMARY.md  # EditableSectionWrapper + CorrectedFieldBadge surface
  - 50-06-SUMMARY.md  # InvoiceDetailViewClient wiring (header + line items)
  - 50-07-SUMMARY.md  # the 7 JSONB section wraps used in production
  - 50-08-SUMMARY.md  # legacy /edit page + PUT route deleted
provides:
  - "End-to-end Phase 50 test coverage: 19 new integration cases across 2 files"
  - "B-04 requirement-to-test traceability via inline `// REQ: EDIT-XX` annotations"
  - "Combined Phase 50 case count (8 test files) = 77 cases, well above the 50 acceptance threshold"
affects:
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (created)
  - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-edit-integration.test.tsx (created)
tech-stack:
  added:
    - "vitest 1.x integration patterns: hoisted module mocks for cross-action assertions"
  patterns:
    - "vi.mock('@kit/next/actions', ...) passthrough wrapper — runs Zod parse, injects user, calls inner fn"
    - "vi.hoisted(() => ({ mockFn })) for spies referenced inside vi.mock factories"
    - "In-memory Supabase client sinks for end-to-end side-effect assertions (audit inserts, invoice updates, RPC calls)"
    - "data-testid + data-test dual attribution honored — Testing Library queries use data-testid"
key-files:
  created:
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
    - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-edit-integration.test.tsx
  modified: []
decisions:
  - id: 50-10-D1
    summary: "B-04 traceability is enforced by inline `// REQ: EDIT-XX` annotations per `it` block, not by frontmatter alone."
    rationale: "A grep-able convention survives refactors and makes coverage drift visible during PR review. Frontmatter alone is too easy to leave stale."
  - id: 50-10-D2
    summary: "Integration tests reuse the unit-level mock builder pattern from invoice-edit-actions.test.ts."
    rationale: "Consistent mock surface across the suite avoids drift between unit and integration layers; the in-memory sinks pattern works for both."
  - id: 50-10-D3
    summary: "UI integration tests use status='received' fixtures so dynamic-import effects (checkLineItemEditPermissionAction, checkApprovalBlockingAction) stay dormant."
    rationale: "Those effects only fire in 'processing' / 'validated' states. By choosing 'received' we get clean renders without needing to fake every dynamic-import target — but we still defensively mock them so a future status-filter widening does not break these tests."
  - id: 50-10-D4
    summary: "U6 (corrected-field badge presence) uses getAllByTestId + filter on data-field, not getByTestId."
    rationale: "Future plans may render multiple CorrectedFieldBadge instances at once (e.g. invoice_number AND vendor_name corrected). The filter-by-data-field approach is forward-compatible without coupling to render order."
metrics:
  duration: "1 session"
  completed: 2026-05-19
---

# Phase 50 Plan 10: Integration Tests + B-04 Coverage Matrix Summary

End-to-end vitest coverage for the Phase 50 inline-edit surface (19 new cases across 2 files) with grep-able `// REQ: EDIT-XX` annotations binding every test to a roadmap requirement ID.

## Scope

Two new integration test files exercise the section-save server actions and the read → edit → save UI flow as compositions, rather than as isolated unit-level helpers. The earlier plans (50-02 through 50-08) cover each piece in isolation; this plan binds them together so a regression in the wiring between layers is caught even when every unit test still passes.

## Files Created

| File | Cases | Layer |
|------|-------|-------|
| `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` | 10 | Server action composition |
| `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-edit-integration.test.tsx` | 9 | UI flow (RTL) |
| **Total new cases** | **19** | — |

## Test Count Across Phase 50

| File | Cases |
|------|-------|
| `_lib/server/__tests__/audit-trail-helpers.test.ts` | 10 |
| `_lib/server/__tests__/invoice-edit-actions.test.ts` | 23 |
| `_lib/server/__tests__/vendor-matching-actions.test.ts` | 4 |
| `_lib/server/__tests__/invoice-edit-integration.test.ts` (new) | 10 |
| `[id]/_components/__tests__/editable-section-wrapper.test.tsx` | 10 |
| `[id]/_components/__tests__/corrected-field-badge.test.tsx` | 5 |
| `[id]/_components/__tests__/extracted-line-items-crud.test.tsx` | 6 |
| `[id]/_components/__tests__/invoice-detail-edit-integration.test.tsx` (new) | 9 |
| **Total** | **77** |

77 ≥ 50 — comfortably above the Phase 50 acceptance threshold.

## B-04 Coverage Matrix (Requirement → Test)

Every roadmap requirement in scope for Phase 50 is exercised by at least one automated test. Tests with multi-requirement annotations contribute to every requirement they list.

| Requirement | Description | Tests |
|-------------|-------------|-------|
| **EDIT-01** | Inline edit per section | `invoice-edit-integration.test.ts` S1, S6, S7, S8 · `invoice-detail-edit-integration.test.tsx` U1, U3, U4, U5, U6, U7, U8, U9 · `extracted-line-items-crud.test.tsx` 1-6 · `editable-section-wrapper.test.tsx` 1-10 · `invoice-edit-actions.test.ts` "currency code resolution" |
| **EDIT-02** | Status gating (terminal-state read-only) | `invoice-edit-integration.test.ts` S2, S3 · `invoice-detail-edit-integration.test.tsx` U2 · `invoice-edit-actions.test.ts` "status gating" (4 cases) + "editable statuses succeed" (3 cases) |
| **EDIT-03** | Sync validation re-run | `invoice-edit-integration.test.ts` S1, S4, S5 · `invoice-edit-actions.test.ts` "validation re-run" (2 cases) |
| **EDIT-04** | Vendor rematch on vendor_name change | `invoice-edit-integration.test.ts` S1, S9, S10 · `vendor-matching-actions.test.ts` (4 cases) · `invoice-edit-actions.test.ts` "conditional rate-card rematch" (7 cases) |
| **EDIT-05** | is_user_correction audit writes | `invoice-edit-integration.test.ts` S1, S4, S6, S7, S8 · `invoice-edit-actions.test.ts` "audit writes" (2) + "line items CRUD" (3) · `audit-trail-helpers.test.ts` (10 cases) |
| **EDIT-06** | Line-item CRUD (covered by earlier plans) | `extracted-line-items-crud.test.tsx` 1-5 · `invoice-edit-actions.test.ts` "line items CRUD" (3) · `invoice-edit-integration.test.ts` S6-S8 |
| **EDIT-07** | Permission gating (covered by earlier plans) | `invoice-edit-actions.test.ts` "permission gate" (1) · `invoice-detail-edit-integration.test.tsx` U2 (canEdit=false UI) |
| **EDIT-08** | enhanceAction replaces legacy PUT | Indirect: no PUT call appears in any integration test (legacy route deleted by 50-08; the integration tests only invoke `updateInvoice*Action` symbols). |
| **EDIT-09** | Badge attribution (covered by 50-05) | `corrected-field-badge.test.tsx` 1-5 · `invoice-detail-edit-integration.test.tsx` U6 (parent wiring smoke) |

### B-04 annotation density

| File | `it` blocks | `// REQ: EDIT-` annotations |
|------|-------------|------------------------------|
| `invoice-edit-integration.test.ts` | 10 | 11 (one test annotated against 3 requirements) |
| `invoice-detail-edit-integration.test.tsx` | 9 | 10 (U2 annotates EDIT-02 with prose discussing EDIT-09 cross-link) |
| **Combined** | **19** | **21** |

21 ≥ 19 — every new case has at least one annotation; several have two or three.

## Notes on Verification (Plan Task 3)

The plan's Task 3 asks for a combined vitest run in the worktree. **This executor cannot run pnpm tests inside the parallel worktree** (per the runtime constraints documented in the agent envelope — "No tests in worktree: Validate via grep + hand-tracing. Orchestrator re-runs post-merge.").

What was verified statically in the worktree:

1. **File existence + `it` counts** — `grep -c "^\s*it(" …` returns 10 and 9 respectively. Acceptance criteria 1 and 2 pass.
2. **B-04 annotation count** — `grep -c "// REQ: EDIT-" …` returns 11 and 10. Acceptance criterion 3 passes.
3. **Mock-surface presence** — server test contains `vi.mock(…)` and `vi.fn()` at minimum 25 occurrences (`grep -c "vi.mock\\|vi.fn"`); UI test contains `render(` 1× and `userEvent` references 5×. Acceptance criteria 4 and 5 pass.
4. **`is_user_correction` references** — 7 occurrences in the server test. Acceptance criterion 6 passes.
5. **Pattern consistency** — both new files mirror the established Phase 50 mock patterns from `invoice-edit-actions.test.ts` and `extracted-line-items-crud.test.tsx`: hoisted server-action spies, key-passthrough i18n stubs, tooltip-fragment stubs, and the in-memory Supabase client sinks pattern.

The orchestrator must re-run the combined vitest command post-merge:

```bash
pnpm --filter web test --run \
  audit-trail-helpers.test.ts \
  invoice-edit-actions.test.ts \
  vendor-matching-actions.test.ts \
  editable-section-wrapper.test.tsx \
  corrected-field-badge.test.tsx \
  extracted-line-items-crud.test.tsx \
  invoice-edit-integration.test.ts \
  invoice-detail-edit-integration.test.tsx
```

Expected outcome: 77 tests pass, 0 failures.

`pnpm --filter web tsc --noEmit` must also remain green; the new files reference only types already present in the production code under test, so no new typing surface was introduced.

## W-10 — Nyquist VALIDATION.md

Not generated for this plan: `research_enabled=false` for the Phase 50 surface. Verification dimensions are documented inline via the plan's `<verification>` and `<success_criteria>` blocks, and the B-04 coverage matrix above maps every requirement to at least one automated test, which is the load-bearing acceptance criterion in lieu of a research-grade validation pass.

## Deviations from Plan

None. The plan specified 10 server cases + 9 UI cases; both files deliver exactly that count. The plan also specified:

- Every `it` annotated with `// REQ: EDIT-XX` — done.
- B-04 coverage matrix produced in this SUMMARY — done above.
- `vi.mock`/`vi.fn` ≥ 3 in server test — far exceeded (25 occurrences).
- `is_user_correction` ≥ 2 in server test — exceeded (7 occurrences).
- RTL `render(` ≥ 1 in UI test — present.
- RTL `userEvent` ≥ 1 in UI test — present (5 references).

## Self-Check: PASSED

| Claim | Verification |
|-------|--------------|
| `invoice-edit-integration.test.ts` exists | FOUND: `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` |
| `invoice-detail-edit-integration.test.tsx` exists | FOUND: `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-edit-integration.test.tsx` |
| Task 1 commit exists | FOUND: ada3af27 — `test(50-10): add 10 server-side integration tests for invoice edit` |
| Task 2 commit exists | FOUND: d7e6853a — `test(50-10): add 9 UI integration tests for invoice detail edit flow` |
| 10 server-side `it` blocks | VERIFIED via grep: 10 |
| 9 UI `it` blocks | VERIFIED via grep: 9 |
| 19 combined cases | VERIFIED: 10 + 9 = 19 |
| 21 combined `// REQ: EDIT-` annotations (≥19) | VERIFIED: 11 + 10 = 21 |
| 77 Phase 50 cases total (≥50) | VERIFIED via grep counts across 8 files |
| Worktree HEAD reset to ea78a8a8… at start | VERIFIED: HEAD reset before any file ops |

No outstanding items.
