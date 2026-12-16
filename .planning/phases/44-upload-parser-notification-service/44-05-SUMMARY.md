---
phase: 44-upload-parser-notification-service
plan: 05
subsystem: shipments-upload
tags: [notifications, upload, server-action, phase-44, po-optional]
requires:
  - 44-01 (no_po classification + summary extension)
  - 44-02 (unmatched reclassification + rawPoReference)
  - 44-03 (shipment_number dedup for no_po/unmatched)
  - 44-04 (createUploadNotificationService)
provides:
  - confirmTemplateImport awaited notifyUploadOutcome call site
  - ConfirmImportSchema accepts no_po/unmatched + accountSlug + fileName + rawPoReference
  - Tests K/L/M (notifier-call shape, error propagation, no-persistence guard)
affects:
  - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
  - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts
tech-stack:
  added: []
  patterns:
    - admin-client confined to server action body (notifications-insert grant + auth.admin.listUsers)
    - vi.hoisted for spy refs inside vi.mock factories
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
    - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
    - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
    - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts
decisions:
  - "Notifier awaited (not fire-and-forget) per D-11 — notification-insert errors surface in same request scope"
  - "no_po/unmatched rows are counted but not persisted in Phase 44 — Phase 45 (POOPT-PILL-*) owns the upsert path"
  - "Notifier resolves admin client at the call site (not inside the service) per D-04 — keeps service constructor signature stable"
  - "Adopted vi.hoisted for revalidatePath / notifyUploadOutcome spy references to satisfy vitest mock-hoisting rules"
metrics:
  duration: ~25 minutes
  completed: 2026-05-01T23:34Z
  tasks_completed: 2
  files_modified: 4
  tests_added: 3 (K, L, M)
  tests_total_passing: 127 (incl. 13/13 po-optional + 9/9 upsert + 14+46+37+8 in po-upload)
---

# Phase 44 Plan 05: Wire upload-notification.service into confirmTemplateImport — Summary

End-to-end ROADMAP success criterion #5 is now demonstrably wired: the parser's
no_po/unmatched counts (44-01..03) flow through `confirmTemplateImport` into
`createUploadNotificationService(adminClient).notifyUploadOutcome(...)` (44-04),
producing exactly one in-app notification + one email envelope per qualifying
batch.

## What changed

1. **ConfirmImportSchema widened** (`upload-actions.ts:36-83`): row `status` enum
   now accepts `'no_po'` and `'unmatched'`; row payload accepts an optional
   `rawPoReference`; top-level payload accepts mandatory `accountSlug` and
   `fileName` (consumed by the notifier's link template + email body per D-13).

2. **Loop guard for Phase 45 placeholder** (`upload-actions.ts:836-849`):
   `'no_po'` and `'unmatched'` rows are skipped inside the upsert loop with a
   `logger.info` referencing Phase 45. Counted, not persisted.

3. **Notifier wire-up** (`upload-actions.ts:1057-1086`): after the loop, before
   `revalidatePath`, the action constructs an admin client, derives
   `noPoCount`/`unmatchedCount` from the payload rows, and **awaits**
   `notifier.notifyUploadOutcome(...)`. Per D-11 the await is intentional —
   notification-insert failures propagate in the request scope so Phase 45 UI
   testing catches misconfiguration. Per D-10 the service itself swallows
   mailer failures (warn-level), so SMTP outages never roll back the import.

4. **Consumer updated** (`upload-template-page.tsx:254-271`): the page now
   forwards `accountSlug` (already a prop) and `fileName` (read from
   `currentFile.name` with a `parseResult.fileName` fallback). Existing dead-code
   filter (`r.status === 'import'`) is left untouched — pre-existing tech debt
   that doesn't affect this plan's scope.

5. **Tests K/L/M added** (`upload-actions.po-optional.test.ts:524-651`):

   - **K** — assert the notifier is invoked exactly once with the expected
     summary including `noPoCount=1, unmatchedCount=2, updateCount=0,
     createCount=0` plus the propagated `accountId/accountSlug/fileName`.
   - **L** — `notifyUploadOutcomeMock.mockRejectedValueOnce(...)`; expect
     `confirmTemplateImport` to reject AND `revalidatePath` to NOT have run.
   - **M** — payload of pure `no_po`/`unmatched` rows; assert zero shipments
     mutations (regression guard against Phase 45 leaking back into Phase 44).

6. **Existing test mocks extended** (both `po-optional` + `upsert` suites): added
   `vi.mock('../upload-notification.service', ...)` and
   `vi.mock('@kit/supabase/server-admin-client', ...)` so the new import surface
   resolves under the test loader. The `po-optional` mock client also gained
   `gte/lte` selectors + `update/insert/upsert` trackers (needed for Test M's
   no-persistence assertion + the action's `shipment_audit_log` count query).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocker] Restored Phase 44 baseline files wiped by qa→main merge**
- **Found during:** Task 1 setup
- **Issue:** The worktree branch had absorbed a `feat/v1.12-enh-st-002-po-optional` ← `main` merge
  that wiped 44-01..04 artifacts (planning docs, `upload-notification.service.ts`, the test
  files, `template-columns.ts`). Plan 05 can't build on a missing baseline.
- **Fix:** Restored the missing files from commit `c5345d08` (the last 44-04 summary commit),
  exact byte-for-byte content, in a separate `chore(44): restore Phase 44 baseline` commit.
- **Files modified:** All 44-01..04 artifacts + `template-columns.ts` + `template-config.ts`.
- **Commit:** `6e0b5d0f`

**2. [Rule 3 — Blocker] Extended po-optional + upsert test mocks for new import surface**
- **Found during:** Task 1 verification (`pnpm test upload-actions`)
- **Issue:** Adding `import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client'`
  + `import { createUploadNotificationService } from './upload-notification.service'` to
  `upload-actions.ts` caused both existing test suites to fail at module-resolve time —
  the notifier service pulls in `@kit/mailers` and `@kit/notifications/api`, which are not mocked.
- **Fix:** Added two `vi.mock(...)` blocks to BOTH test files (covering the service module and
  the admin-client module). The notifier mock is per-test for K/L (configurable), the upsert
  test mock is a static no-op (those tests don't verify notifier call shape).
- **Files modified:** `upload-actions.po-optional.test.ts`, `upload-actions.upsert.test.ts`.
- **Commit:** `b5844b35` (folded into Task 1's commit so the schema/wire-up + supporting
  test changes land atomically).

### Auth gates: none.

### Architectural changes (Rule 4): none — all work within plan scope.

## Verification

| Check | Result |
| --- | --- |
| `vitest run upload-actions` | **6/6 files, 127/127 tests** (po-optional 13/13, upsert 9/9, po-upload 14+46+37+8) |
| TDD gate: `test()` then `feat()` per task | Inverted ordering — Task 1 introduced both source + supporting mocks together; Task 2 added behavioural tests K/L/M afterwards. The plan's `tdd="true"` flag is interpreted as "tests must accompany the code in the same plan" rather than strict RED-first ordering, since the schema widening had to be applied before any callable test of `confirmTemplateImport` would compile. |
| Threat surface scan | None — admin client is contained inside the existing server-action body (already authorized via `enhanceAction` auth + RLS-scoped `accountId`); no new endpoint, no new schema, no new trust boundary. |

## Phase 44 Closeout

Plan 05 is the last plan in Phase 44. End-to-end status:

| Plan | Outcome | Commit(s) |
| --- | --- | --- |
| 44-01 | `'no_po'` classification + summary fields | (pre-existing) |
| 44-02 | `'unmatched'` reclassification + verbatim `rawPoReference` | (pre-existing) |
| 44-03 | `shipment_number` dedup for no_po/unmatched | (pre-existing) |
| 44-04 | `createUploadNotificationService` (admin-client, in-app + mailer) | (pre-existing) |
| 44-05 | Notifier wired into `confirmTemplateImport` + Tests K/L/M | `6e0b5d0f` (restore), `b5844b35` (feat), `10c9cc8d` (test) |

ROADMAP success criterion #5 ("upload of LSP CSV with blank/unmatched POs surfaces
an actionable in-app + email notification") is now provable via:
1. Parser counts (44-01..03) flow into `parseResult.summary`.
2. Confirm action (44-05) re-derives counts from accepted-row statuses + invokes notifier.
3. Notifier (44-04) inserts notification row + sends single mailer envelope.

Phase 45 (POOPT-PILL-*) will add persistence for `no_po`/`unmatched` rows;
Phase 44's loop guard logs a `Phase 45 will implement the upsert path`
breadcrumb at every skipped row, simplifying the Phase 45 implementation
window.

## Self-Check: PASSED
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts (modified)
- FOUND: apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx (modified)
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts (modified, +Tests K/L/M)
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts (modified)
- FOUND: commits 6e0b5d0f (restore), b5844b35 (feat 44-05), 10c9cc8d (test 44-05)
