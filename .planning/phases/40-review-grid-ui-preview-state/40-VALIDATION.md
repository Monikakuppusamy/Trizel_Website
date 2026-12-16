---
phase: 40
slug: review-grid-ui-preview-state
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-04-26
reconstructed_from:
  - 40-01-PLAN.md / 40-01-SUMMARY.md
  - 40-02-PLAN.md / 40-02-SUMMARY.md
  - 40-03-PLAN.md / 40-03-SUMMARY.md
  - 40-VERIFICATION.md
  - 40-HUMAN-UAT.md
---

# Phase 40 — Validation Strategy

> Retroactive validation reconstruction for the Phase 40 PO upload preview state. All 6 ROADMAP requirements (UPLD-02, UPLD-03, UPLD-04, UPLD-05, UPLD-07, UPLD-08) now have automated coverage in addition to the 5/5 manual UAT pass.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 2.1.8 + @testing-library/react 16.1.0 + @testing-library/user-event 14.5.2 |
| **Environment** | jsdom |
| **Config file** | `apps/web/vitest.config.ts` |
| **Global setup** | `apps/web/test/setup.ts` (mocks `next/navigation`, `next/headers`, `@kit/ui/{card,badge,separator,table,sonner}`) |
| **Quick run command** | `cd apps/web && pnpm exec vitest run po-upload-page-actions.test po-preview-table.test po-upload-page.test` |
| **Full suite command** | `pnpm --filter web test:run` |
| **Estimated runtime** | ~1 second for the three Phase 40 files (36 tests) |

Note on the `pnpm --filter web test:run -- <pattern>` form: the `--` separator is consumed by the pnpm script wrapper rather than forwarded to vitest, so it runs the entire suite. Use `cd apps/web && pnpm exec vitest run <pattern>` to scope a run to specific files.

---

## Sampling Rate

- **After every task commit (touching purchase-orders surfaces):** Run the Quick command above (~1s).
- **After every plan wave:** Run the Full suite command (currently has 60 pre-existing failures unrelated to Phase 40 in rate-cards / partner-detection / billing namespaces; Phase 40's three files are green).
- **Before `/gsd-verify-work`:** Quick command must be green.
- **Max feedback latency:** ~1 second for Phase 40 surfaces.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 40-01-01 | 01 | 1 | UPLD-02, UPLD-07 | T-40-01..06 | parsePoUploadAction returns discriminated-union; never throws to client; auth re-checked via has_permission RPC | unit | `cd apps/web && pnpm exec vitest run po-upload-page-actions.test` | ✅ | ✅ green (7 tests) |
| 40-02-01 | 02 | 1 | UPLD-02, UPLD-03, UPLD-08 | T-40-07, T-40-08 | XSS via React text-content escaping; pure render component | unit (component) | `cd apps/web && pnpm exec vitest run po-preview-table.test` | ✅ | ✅ green (14 tests) |
| 40-03-01 | 03 | 2 | UPLD-02, UPLD-04, UPLD-05, UPLD-07 | T-40-09..13 | Confirm gate gated server-side in Phase 41; client gate is UX hint; Cancel resets state without router.push; React text-content escaping handles cell values | integration (component) | `cd apps/web && pnpm exec vitest run po-upload-page.test` | ✅ | ✅ green (15 tests) |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

### Test Files (created by auditor)

1. `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-page-actions.test.ts` — 7 tests
   - Success path: `{success: true, pos: ParsedPo[]}` shape
   - Empty success path (UPLD-07): `{success: true, pos: []}` for parser empty array
   - Error: `invalid_xlsx` for parser-thrown 'Invalid XLSX file'
   - Error: `empty_workbook` for parser-thrown 'Workbook has no sheets'
   - Error: `forbidden` when `has_permission` returns false or RPC errors
   - Commit: `b2e35fc8`

2. `apps/web/app/home/[account]/purchase-orders/_components/__tests__/po-preview-table.test.tsx` — 14 tests
   - 4-column table render with Card wrapper (UPLD-02)
   - One row per ParsedPo, line item count accuracy
   - Auto-expanded error sub-rows with `Row N: <message>` template (UPLD-03)
   - Header-conflict errors render under offending PO (UPLD-08)
   - Warning sub-rows render after errors in amber channel
   - Orphan `__no_po__` renders as `Unassigned rows` with em-dash store
   - Commit: `ead9bbc8`

3. `apps/web/app/home/[account]/purchase-orders/_components/__tests__/po-upload-page.test.tsx` — 15 tests
   - Confirm Upload disabled when any PO has errors + helper text (UPLD-04)
   - Cancel resets `flowState` to empty without router.push; dropzone returns (UPLD-05)
   - Zero data rows → `data-test="po-no-pos-found"` rendered, Confirm absent (UPLD-07)
   - Stat card accuracy for POs found / line items / ready / errored (UPLD-02 page-level)
   - Commit: `f8aad4e4`

**Total: 36 automated tests, all green.**

### Coverage Map (Requirement → Test)

| Requirement | Source Plans | Covered By |
|-------------|--------------|------------|
| UPLD-02 | 01, 02, 03 | All three test files |
| UPLD-03 | 02 | `po-preview-table.test.tsx` (auto-expand + Row N: template) |
| UPLD-04 | 03 | `po-upload-page.test.tsx` (disabled gate + helper text) |
| UPLD-05 | 03 | `po-upload-page.test.tsx` (Cancel reset + no router.push) |
| UPLD-07 | 01, 03 | `po-upload-page-actions.test.ts` (server side) + `po-upload-page.test.tsx` (UI side) |
| UPLD-08 | 02 | `po-preview-table.test.tsx` (header-conflict error sub-rows) |

---

## Wave 0 Requirements

*Existing infrastructure covers all phase requirements. The auditor added 4 test-resolution stub files alongside the test commits to allow Vitest's catch-all `@kit/ui` → `packages/ui/src` and `@kit` → `packages` aliases to resolve sub-path imports of `@kit/ui/button`, `@kit/ui/sonner`, `@kit/ui/trans`, and `@kit/next/actions`.*

| Stub File | Re-exports |
|-----------|-----------|
| `packages/ui/src/button.tsx` | `Button`, `buttonVariants` from `./shadcn/button` |
| `packages/ui/src/sonner.tsx` | `Toaster` from `./shadcn/sonner`; `toast` from `sonner` |
| `packages/ui/src/trans.tsx` | `Trans` from `./makerkit/trans` |
| `packages/next/actions.ts` | `enhanceAction` from `./src/actions/index` |

These shims are inert at runtime — Next.js production builds resolve `@kit/ui/button` and similar sub-paths via the `exports` field in each package's `package.json`, which points at the shadcn / makerkit / src/actions canonical locations. The shims are only consulted by the Vite resolver in the test environment.

> **Note for future maintainers:** A cleaner pattern would be to add explicit aliases (`'@kit/ui/button': resolve(__dirname, '../../packages/ui/src/shadcn/button.tsx')`, etc.) to `apps/web/vitest.config.ts` so the shadow files can be deleted. This validation pass deferred that change to keep the diff scoped to test files.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Visual confirmation of dropzone locked state during parse (opacity-60, animated spinner, "Parsing &lt;filename&gt;…" copy) | D-10 | Animation timing and visual rendering require a browser; jsdom does not paint or animate | See `40-HUMAN-UAT.md` test #5 |
| Browser-level confirmation that `Cancel` does not navigate the URL when the parse is in flight (race-condition timing) | UPLD-05 / WR-01 | Requires a real `useTransition` + Next.js navigator interaction over the network; the `requestIdRef` discard is unit-tested but observable URL stability needs a browser | See `40-HUMAN-UAT.md` test #4 |
| Visual confirmation of dark-mode amber/green pairings for error/warning/ready badges (WR-04) | UPLD-03 | Tailwind dark-mode class compilation is build-time; visual contrast judgment requires a real browser theme toggle | UAT against the staging build |

The remaining 3 of 5 UAT scenarios (drop xlsx → preview, error sub-row expansion, zero data rows → No POs found) are now redundantly covered by automated tests above; they remain in the manual UAT log as historical evidence rather than as required gates.

---

## Validation Audit 2026-04-26

| Metric | Count |
|--------|-------|
| Gaps found | 6 (all 6 requirements MISSING automated coverage) |
| Resolved (auditor) | 6 |
| Escalated to manual-only | 3 (visual-only behaviors that don't displace automated coverage) |
| Test files created | 3 |
| Tests added | 36 |
| Commits | 3 (test files) + 1 (this doc) |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: all three plans have automated tests (no 3 consecutive uncovered)
- [x] Wave 0 covers all MISSING references (4 stub re-exports created alongside tests)
- [x] No watch-mode flags
- [x] Feedback latency < 1s for the Phase 40 quick command
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-04-26
