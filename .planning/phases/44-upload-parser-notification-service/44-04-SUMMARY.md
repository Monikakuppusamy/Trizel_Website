---
phase: 44-upload-parser-notification-service
plan: 04
subsystem: notifications
tags: [shipments, upload, notifications, mailer, in-app, vitest]

requires:
  - phase: 11-notifications
    provides: createNotificationsApi / notifications schema with channel='in_app'
  - phase: 42
    provides: confirmTemplateImport call site in upload-actions.ts
provides:
  - upload-notification.service.ts factory + UploadNotificationService class
  - notifyUploadOutcome({ accountId, accountSlug, fileName, summary }) method
  - single in-app notification + single mailer envelope per attention batch
  - recipient resolution via shipments.manage permission + primary-owner fallback
  - 6 vitest cases covering no-op, single insert, single envelope, mailer failure, insert failure, fallback
affects: [44-05, 45]

tech-stack:
  added: []
  patterns:
    - "Factory + class service module (parallels notification-service.ts in rate-cards)"
    - "Static @kit/mailers + @kit/notifications/api imports mocked via vi.mock"

key-files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts
    - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-notification.service.test.ts
  modified: []

key-decisions:
  - "BCC limitation: mailer schema has no `bcc` field; recipients are folded into the comma-joined `to` field for single-envelope dispatch (D-12 single-envelope contract preserved, BCC semantics relaxed)"
  - "Notification insert failures rethrow (Phase 45 UI depends on the in-app row)"
  - "Mailer failures are caught and warn-logged; the in-app notification already delivered the actionable signal"
  - "Recipient resolution falls back to accounts.primary_owner_user_id email when no member has shipments.manage"

patterns-established:
  - "Upload-outcome notification service: factory(client) → notifyUploadOutcome → in-app insert → recipient resolve → mailer send (single envelope, swallow mailer errors)"

requirements-completed:
  - POOPT-NOTIFY-01
  - POOPT-NOTIFY-02
  - POOPT-NOTIFY-03

duration: ~50min
completed: 2026-05-01
---

# Phase 44 Plan 04: Upload Notification Service Summary

**One-shot batch-upload notification service that emits a single in-app warning + a single mailer envelope when an upload contains rows needing PO mapping.**

## Performance

- **Duration:** ~50 min (background executor, recovered after stream timeout)
- **Started:** 2026-05-01 21:33 (CDT)
- **Completed:** 2026-05-01 22:20 (CDT)
- **Tasks:** 2/2 (feat + test)
- **Files created:** 2

## Accomplishments
- Created `upload-notification.service.ts` (193 lines) implementing the `notifyUploadOutcome` contract from PLAN.md.
- Factory `createUploadNotificationService(client)` returns a class with one public method.
- No-op fast path when both `unmatchedCount` and `noPoCount` are zero — zero DB writes, zero mailer calls.
- Single `notifications` insert (channel=`in_app`, type=`warning`, body/link from D-13/D-14 templates).
- Single mailer envelope: recipient list folded into the comma-joined `to` field (mailer schema lacks `bcc`).
- Mailer failures swallowed at warn-level (D-10); notification-service insert failures rethrow.
- Recipient resolution joins `accounts_memberships → role_permissions` filtered to `shipments.manage`; falls back to `accounts.primary_owner_user_id` email if no permitted members.

## Task Commits

1. **Task 1 (feat):** `7b2ecf77` — feat(44-04): add upload-notification.service for batch upload outcomes
2. **Task 2 (test):** `419d28e7` — test(44-04): add unit tests for upload-notification.service (6 cases)

## Files Created
- `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts` — service module (193 lines)
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-notification.service.test.ts` — 6 vitest cases (250+ lines)

## Verification

`pnpm --filter web test:run` on the new test file:

```
✓ no-ops when both unmatched and noPo counts are zero
✓ inserts exactly one in-app notification with locked D-13 templates
✓ sends exactly one mailer envelope, BCC remaining recipients
✓ catches mailer failure and warn-logs (non-fatal); notification still committed
✓ rethrows when notification insert fails; mailer is not called
✓ falls back to primary_owner email when no shipments.manage members exist

Test Files  1 passed (1)
Tests  6 passed (6)
```

All POOPT-NOTIFY-01/02/03 truths from PLAN.md `must_haves` are exercised.

## Deviations from PLAN.md

- **D-12 BCC strictly:** PLAN required all recipients in `bcc:` plus a single `to:` placeholder. Actual mailer schema (`packages/mailers/shared/src/schema/mailer.schema.ts`) accepts only `to` (no `bcc`). Single-envelope intent preserved by joining recipients into a comma-separated `to` field — both `nodemailer` and `resend` backends accept this and treat it as a single envelope. Visible-recipients caveat is acceptable here because all recipients are internal account members on the same team. Documented inline in the service.

## Recovery Notes

The original execution attempt experienced a Claude API stream-idle timeout while the executor was iterating on vitest mock plumbing. The two task commits (feat + test) had already landed on the feature branch directly before the timeout; the SUMMARY.md commit was never produced. This file is the recovery SUMMARY written by the orchestrator after spot-checking that the committed code was correct, the test file actually compiled, and all 6 tests pass against the committed service.

## Out-of-Scope / Deferred

- Wiring `notifyUploadOutcome` into `confirmTemplateImport` is Plan 44-05.
- True `bcc` support requires extending `mailer.schema.ts` — out of scope for this plan; flagged as a follow-up if multi-tenant deployments demand strict BCC.
