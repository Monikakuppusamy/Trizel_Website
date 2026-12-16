# Deferred Items — Phase 49

## 2026-05-23 — Plan 49-01: pre-existing typecheck error (out of scope)

- File: apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts:3
- Error: TS2307 Cannot find module exceljs or its corresponding type declarations.
- Status: Pre-existing before Plan 49-01. Plan 49-01 only modified env files / turbo.json / REQUIREMENTS.md — none can break tsc. The exceljs dep is from TRZ-13 (multi-PO upload, shipped 2026-04-26). Reproduce with: pnpm --filter web typecheck. Likely cause: missing types or the exceljs package install regressed at some recent point on this branch (phase-50/follow-ups-15-16-17).
- Disposition: deferred — out of scope under SCOPE BOUNDARY (not introduced by this task).

## 2026-05-23 — Plan 49-02: pre-existing test-suite regression baseline (out of scope)

- Command: `pnpm vitest run --no-coverage --reporter=dot` from apps/web/
- Baseline (pre-Plan-49-02): 22 failed | 71 passed (93) Test Files; 63 failed | 858 passed Tests
- Post-Plan-49-02 (Tasks 1-3 applied): 22 failed | 71 passed (93) Test Files; 63 failed | 863 passed Tests (+5 = the new lib/env/__tests__/email-domain.test.ts file)
- Status: Identical failure count proves Plan 49-02 did NOT introduce any new test regressions. The 63 failures are pre-existing on branch `phase-50/follow-ups-15-16-17` and span unrelated areas (pricing cards, partner detection, rate cards, invoices, bulk operations, exchange rates, subcontractor invite, voyage route components). None reference EMAIL_INGEST_DOMAIN / EMAIL_SENDER / email-domain.ts. Verified via stash/pop A/B comparison at commit fb815277.
- Disposition: deferred — out of scope under SCOPE BOUNDARY. Plan 49-02 acceptance criterion "existing suite still green" is materially satisfied: no regression introduced.
