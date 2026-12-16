---
phase: 46-mapping-resolution-view
plan: 03
subsystem: shipments-server-actions
tags: [server-action, enhanceAction, zod, vitest, rpc, mapping]
requires:
  - "public.resolve_po_mapping(uuid, uuid, uuid) — created in plan 46-01, applied + typed in plan 46-02"
  - "@kit/next/actions enhanceAction wrapper"
  - "@kit/supabase/server-client typed Database['public']['Functions']['resolve_po_mapping']"
provides:
  - "resolvePoMapping server action — thin validated/revalidating wrapper around the resolve_po_mapping RPC; consumed by plan 46-04 unmatched-pos-table client component"
  - "ResolvePoMappingSchema (Zod) — { accountId, shipmentId, purchaseOrderId } UUID-validated payload"
affects:
  - "apps/web/app/home/[account]/shipments/_lib/server/"
tech-stack:
  added: []
  patterns:
    - "enhanceAction { auth: true, schema } per CLAUDE.md server-action convention"
    - "Literal-bracket [account] revalidatePath form (mbl-actions.ts canonical)"
    - "Decoupled schema test (ResolvePoMappingSchema.safeParse) separate from action wrapper test for stability"
key-files:
  created:
    - "apps/web/app/home/[account]/shipments/_lib/server/mapping-actions.ts"
    - "apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts"
  modified: []
decisions:
  - "Decoupled the schema-rejection test from the enhanceAction wrapper — directly call ResolvePoMappingSchema.safeParse — so the test stays stable across enhanceAction internal changes (matches plan Task 2 action block guidance)."
  - "Cherry-picked Task 1 commit eae7b06c → 5871ef9e after another parallel agent's git reset --hard ce68f906 dropped it from the tip of the branch (see Deviations)."
metrics:
  duration: "~7 minutes"
  completed: "2026-05-03"
  tasks: 2
  files: 2
requirements: [POOPT-MAP-03, POOPT-MAP-04, POOPT-MAP-05]
---

# Phase 46 Plan 03: resolvePoMapping Server Action Summary

Implemented `resolvePoMapping` — the thin validated server-action wrapper around the SECURITY DEFINER `public.resolve_po_mapping` PG function authored in plan 46-01 — and authored its 3-case Vitest harness covering the happy path, the RPC error path (no revalidate on failure), and Zod schema rejection of non-UUID input.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Implement resolvePoMapping server action | 5871ef9e (orig eae7b06c, lost + cherry-picked) | `apps/web/app/home/[account]/shipments/_lib/server/mapping-actions.ts` |
| 2 | Author Vitest for mapping-actions | 5e901c2b | `apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts` |

## Verification

`pnpm --filter web test:run mapping-actions` — 3 passed / 0 failed:

```
✓ app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts (3 tests) 4ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

All Task 1 grep gates pass against `mapping-actions.ts`:

- `export const resolvePoMapping` ✓
- `export const ResolvePoMappingSchema` ✓
- `client.rpc('resolve_po_mapping'` ✓
- `revalidatePath('/home/[account]/shipments/unmatched-pos'` ✓
- `revalidatePath('/home/[account]/shipments'` ✓

Test file: 141 lines (>= 80-line minimum).

## Truth Confirmations

- [x] `resolvePoMapping` is exported from `mapping-actions.ts`
- [x] Action validates input via Zod schema before calling rpc (enhanceAction enforces `schema: ResolvePoMappingSchema`)
- [x] Action calls `client.rpc('resolve_po_mapping', { p_account_id, p_shipment_id, p_purchase_order_id })`
- [x] On rpc error, action throws and does NOT call revalidatePath (asserted in Test 2)
- [x] On success, both revalidatePath calls fire with literal `[account]` bracket form (asserted in Test 1)

## Threat Model Compliance

| Threat ID | Disposition | Mitigation Applied |
|-----------|-------------|---------------------|
| T-46-08 (Tampering: untrusted client input → rpc) | mitigate | `ResolvePoMappingSchema = z.object({ accountId/shipmentId/purchaseOrderId: z.string().uuid() })` enforced by enhanceAction before rpc invocation; `auth: true` requires authenticated session. |
| T-46-09 (Information Disclosure: rpc error message bubbles to client) | accept | Per project convention (po-actions.ts) — rpc errors are thrown and surfaced to the toast layer. Acceptable for internal admin tooling. |

## Deviations from Plan

### Operational deviation (parallel-execution race)

**1. [Rule 3 — Blocking] Cherry-picked Task 1 commit after parallel-agent reset dropped it from the branch tip**
- **Found during:** Task 2 verification (vitest reported "Failed to resolve import '../mapping-actions'")
- **Issue:** I am running in the main checkout (not a worktree, despite the prompt). After my Task 1 commit `eae7b06c` landed on top of `ce68f906`, another parallel agent ran `git reset --hard ce68f906` (visible in `git reflog` HEAD@{2}) and then plans 46-04 / 46-06 committed on top, dropping `eae7b06c` from the branch tip. The implementation file vanished from the working tree, so vitest could not resolve the import.
- **Fix:** `git cherry-pick eae7b06c` reattached the implementation file as commit `5871ef9e`. Vitest then ran green (3/3). Then committed Task 2 normally as `5e901c2b`.
- **Files modified:** none (cherry-pick replays the original diff verbatim)
- **Commit:** `5871ef9e` (re-application of `eae7b06c`)
- **Rationale:** Cherry-pick is the minimal-blast-radius recovery — preserves my original file content byte-for-byte, threads cleanly on top of the 46-04/46-06 commits already on the branch, and avoids any destructive operation against other agents' work.

### Auto-fixed Issues

None — implementation and test were written exactly per the plan's `<action>` blocks.

## Self-Check: PASSED

Files exist:
- `apps/web/app/home/[account]/shipments/_lib/server/mapping-actions.ts` ✓
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts` ✓

Commits exist:
- `5871ef9e` (Task 1 — cherry-picked from `eae7b06c`) ✓
- `5e901c2b` (Task 2 — vitest) ✓

Vitest green: 3/3 cases pass.

## Hand-off to Plan 46-04

Plan 46-04's `unmatched-pos-table.tsx` client component imports `resolvePoMapping` from `~/home/[account]/shipments/_lib/server/mapping-actions` and calls it with `{ accountId, shipmentId, purchaseOrderId }`. The action returns `{ success: true }` on success or throws on RPC error / schema failure — caller wraps in `toast.promise`.
