---
phase: quick-1-fix-server-client-boundary
plan: 1
subsystem: shipments
tags: [bug-fix, server-client-boundary, next-js, imports]
dependency_graph:
  requires: []
  provides: [shipment-utils.ts with pure utility functions]
  affects: [shipments page rendering]
tech_stack:
  added: []
  patterns: [pure utility file outside server/ folder for shared functions]
key_files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
    - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
decisions:
  - "Extracted computeBufferDays and getBufferStatus to shipment-utils.ts (no imports) — safe for client and server"
  - "type-only imports from server files remain in client components — safe, erased at compile time"
metrics:
  duration: 5 min
  completed: "2026-02-25"
  tasks_completed: 2
  files_changed: 3
---

# Quick Fix 1: Fix Server/Client Boundary Bug - Move getBufferStatus Summary

**One-liner:** Extracted `computeBufferDays` and `getBufferStatus` from server-only `shipment-queries.ts` into a new `shipment-utils.ts` file with zero imports, then updated `shipment-table.tsx` to import from the new file instead of the server module.

## What Was Done

Fixed a Next.js server/client boundary violation that caused a 500 error on `/home/[account]/shipments`.

**Root cause:** `shipment-table.tsx` (`'use client'`) had a runtime import of `getBufferStatus` from `shipment-queries.ts`, which itself imported `getSupabaseServerClient` from `@kit/supabase/server-client` (server-only). This pulled the entire server module into the client bundle, triggering Next.js's server-only boundary check.

**Fix applied:**
1. Created `_lib/shipment-utils.ts` with the two pure utility functions and zero imports
2. Updated `shipment-queries.ts` to import both functions from `../shipment-utils` (replacing inline definitions)
3. Updated `shipment-table.tsx` line 16 to import `getBufferStatus` from `../\_lib/shipment-utils` instead of `../\_lib/server/shipment-queries`

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create shipment-utils.ts with pure utility functions | e5a817da | apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts |
| 2 | Update shipment-queries.ts and shipment-table.tsx imports | 9c02d1d9 | _lib/server/shipment-queries.ts, _components/shipment-table.tsx |

## Verification Results

1. `grep -r "from.*server/shipment-queries" _components/shipment-table.tsx` — only `import type` remains (safe, erased at compile time). No runtime imports from server/ folder.
2. `pnpm --filter web typecheck` — no TypeScript errors in any shipment module files. (Pre-existing errors in other files are unrelated to this fix.)
3. `shipment-utils.ts` has zero imports and exports both `computeBufferDays` and `getBufferStatus`.
4. `shipment-queries.ts` imports both functions from `../shipment-utils` and all internal usages at lines 220, 243, 248 remain unchanged.

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- [x] `apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts` exists
- [x] Commit `e5a817da` exists (Task 1)
- [x] Commit `9c02d1d9` exists (Task 2)
- [x] `shipment-table.tsx` imports `getBufferStatus` from `../\_lib/shipment-utils`
- [x] `shipment-queries.ts` imports `computeBufferDays` and `getBufferStatus` from `../shipment-utils`
- [x] No duplicate function definitions in `shipment-queries.ts`
