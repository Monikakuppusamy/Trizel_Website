---
phase: 36
slug: upload-page-route-empty-dropzone
status: partial
nyquist_compliant: false
wave_0_complete: n/a
created: 2026-04-25
reconstructed_from:
  - 36-01-SUMMARY.md
  - 36-02-PLAN.md
  - 36-UAT.md
---

# Phase 36 — Validation Strategy

> Reconstructed retroactively. Plan 02 (Playwright e2e) was scoped and fully specified but **deferred post-go-live** per commit `2cbd98c9`. UPLD-01 and UPLD-06 currently rely on manual UAT (7/8 passed) for verification.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Playwright (would-be — `apps/e2e/`) |
| **Config file** | `apps/e2e/playwright.config.ts` |
| **Quick run command** | `pnpm --filter web-e2e exec playwright test po-upload-page --workers=1` *(future — files do not yet exist)* |
| **Full suite command** | `pnpm test` |
| **Estimated runtime** | ~30s for the planned spec (3 cases × bootstrap) |
| **testIdAttribute** | `data-test` |

Bootstrap helpers available for reuse:
- `apps/e2e/tests/team-accounts/team-accounts.po.ts` — `TeamAccountsPageObject.setup()` (creates owner-role user + team)
- `apps/e2e/tests/authentication/auth.po.ts` — `AuthPageObject` (random email + login)

---

## Sampling Rate

Not applicable — phase already complete and shipped behind manual UAT. Future automated coverage would inherit project defaults:
- After every task commit: spec-targeted Playwright run.
- Before `/gsd-verify-work`: full Playwright suite green.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 36-01-01 | 01 | 1 | UPLD-06 | T-36-01-01 (auth gate) | Server route gated by `purchase_orders.manage`; silent redirect on deny | manual + lint | `pnpm --filter web typecheck && pnpm --filter web lint` (compile-only) | ✅ impl exists / ❌ no e2e | ⚠️ manual-only (UAT pass) |
| 36-01-02 | 01 | 1 | UPLD-01 | T-36-01-02..05 (file validation) | `.xlsx`-only client-side validation, three destructive toasts, console.log accept | manual | n/a — no automated test | ✅ impl exists / ❌ no e2e | ⚠️ manual-only (UAT pass) |
| 36-02-01 | 02 | 2 | UPLD-01, UPLD-06 | — | Playwright e2e covering SC #1/#2/#3 | e2e (planned) | `pnpm --filter web-e2e exec playwright test po-upload-page --workers=1` | ❌ deferred | 🚫 deferred post-go-live |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ manual-only · 🚫 deferred*

---

## Wave 0 Requirements

Existing infrastructure (`apps/e2e/`, Playwright, `TeamAccountsPageObject`) covers all phase requirements. No new framework install needed when Plan 02 is eventually executed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions | Evidence |
|----------|-------------|------------|-------------------|----------|
| Permitted user reaches `/home/{slug}/purchase-orders/upload` and sees empty-state dropzone, title, browse button, helper text | UPLD-06 | Plan 02 (Playwright e2e) deferred post-go-live (commit `2cbd98c9`); no automated regression guard. | Sign in as team primary owner → navigate to `/home/{slug}/purchase-orders/upload` → assert page header "Upload Purchase Orders", dashed dropzone visible, "Browse" button visible, helper text "Accepts .xlsx files using the PO Upload Template" visible. | 36-UAT.md Test 1 + Test 2 — **pass** (2026-04-25) |
| `.xlsx` file accepted (empty state persists, no toast, console.log fires) | UPLD-01 | Same — Plan 02 deferred. | Drop a `.xlsx` file → DevTools console shows `PO upload file accepted: <filename>` → page stays in empty state → no toast appears. | 36-UAT.md Test 4 — **pass** |
| Wrong-type file triggers destructive toast with Download Template action | UPLD-01 | Same — Plan 02 deferred. | Drop a `.pdf`/`.csv`/`.docx` → red toast reads "Please upload a .xlsx file using the PO Upload Template" with a "Download Template" action button → page stays in empty state. | 36-UAT.md Test 5 — **pass** |
| Oversize file (>10 MB) triggers destructive toast | UPLD-01 | Same — Plan 02 deferred (and explicitly excluded from Plan 02 spec to avoid 10 MB fixture bloat). | Drop a >10 MB file → red toast reads "File exceeds 10MB limit. Please reduce file size." → page stays in empty state. | 36-UAT.md Test 6 — **pass** |
| Multi-file drop triggers destructive toast | UPLD-01 | Same — Plan 02 deferred (and excluded from Plan 02 spec for being out of ROADMAP SC scope). | Drop 2+ files at once → red toast reads "Please upload one PO file at a time" → none of the files processed (no console.log). | 36-UAT.md Test 7 — **pass** |
| Download Template toast action navigates to template route | UPLD-01 | Plan 02 spec explicitly excludes this assertion (would trigger real file download mid-test). | Trigger wrong-type toast → click "Download Template" action → navigates to `/home/{slug}/purchase-orders/download-template` and downloads template file. | 36-UAT.md Test 8 — **pass** |
| Unauthorized user (no `purchase_orders.manage`) silently redirected | UPLD-06 (D-02) | E2E bootstrap does not currently seed a non-owner role; no second test user provisioned during UAT. | Sign in as team member without `purchase_orders.manage` → visit `/home/{slug}/purchase-orders/upload` → lands on `/home/{slug}/purchase-orders` with no toast/no 403/no flash of upload page. | 36-UAT.md Test 3 — **skipped** (logged in deferred-items.md) |

---

## Deferred Automated Coverage

When Plan 02 is eventually executed, it will produce two files (per spec in `36-02-PLAN.md`):

- `apps/e2e/tests/purchase-orders/po-upload-page.po.ts` — `PoUploadPageObject` exposing `goto()`, `getDropzone()`, `getBrowseButton()`, `getFileInput()`, `getPageRoot()`, `setFile()`, `readToastText()`, `assertEmptyStateVisible()`.
- `apps/e2e/tests/purchase-orders/po-upload-page.spec.ts` — three test cases covering SC #1 (page renders), SC #2 (`.xlsx` accepted with console.log assertion), SC #3 (wrong-type toast with exact copy).

Plan 02 is fully self-contained — re-running `/gsd-execute-phase 36` (after toggling Plan 02 to active) would close UPLD-01 and UPLD-06 with automated coverage.

The unauthorized-redirect path (Test 3) requires a separate auth-matrix e2e fixture — tracked as a future cross-phase RBAC test pass.

---

## Validation Sign-Off

- [x] Manual UAT executed (7/8 passed, 1 skipped with documented rationale)
- [ ] All requirements have automated verify — **NO** (Plan 02 deferred)
- [x] Wave 0 covers all MISSING references — n/a (existing infra sufficient when Plan 02 runs)
- [x] No watch-mode flags
- [ ] `nyquist_compliant: true` — **NO** (set true after Plan 02 ships)

**Approval:** partial — manual UAT accepted as evidence per user decision 2026-04-25; automated coverage deferred via Plan 02.

---

## Validation Audit 2026-04-25

| Metric | Count |
|--------|-------|
| Requirements | 2 (UPLD-01, UPLD-06) |
| Gaps found | 2 |
| Resolved (automated) | 0 |
| Resolved (manual-only) | 6 manual UAT cases covering both reqs |
| Escalated | 1 (Test 3 unauthorized redirect — needs RBAC fixture) |

**Action taken:** Skip — mark manual-only. User chose to retain UAT-only coverage for this phase rather than execute Plan 02 retroactively. Plan 02 spec preserved verbatim in `36-02-PLAN.md` for future activation.
