---
phase: 34
plan: 02
subsystem: purchase-orders
tags: [route-handler, xlsx, download, auth, has_role_on_account, multi-po]
requires:
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts (Phase 34 Plan 01 — generatePoTemplate)
  - @kit/next/routes (enhanceRouteHandler)
  - @kit/supabase/server-client (getSupabaseServerClient)
  - @kit/shared/logger (getLogger)
  - public.has_role_on_account RPC (Supabase schemas/05-memberships.sql)
provides:
  - GET /home/[account]/purchase-orders/download-template — returns PO_Upload_Template_v1.xlsx with auth + membership enforcement
affects:
  - apps/web/app/home/[account]/purchase-orders/ (new route segment under this dir)
tech-stack:
  added: []
  patterns:
    - "enhanceRouteHandler({ auth: true }) for unauthenticated-request gating"
    - "Zod safeParse on route param (.min(1).max(255)) — clean 400 instead of try/catch-converted 500"
    - "maybeSingle() for slug lookup — distinguishes zero-rows from query error"
    - "Slug-not-found AND non-member collapse to identical 403 — anti-enumeration per D-08 threat model"
    - "has_role_on_account RPC with auto-bound auth.uid() — no userId passed explicitly"
    - "Buffer copied into fresh Uint8Array(byteLength) view to satisfy NextResponse BodyInit (Node Buffer<ArrayBufferLike> is not BufferSource)"
    - "Cache-Control: no-store on success path (D-09)"
    - "Structured logging via getLogger() at every branch (warn for slug-not-found / non-member, error for RPC and generator failure, info on success with byte count)"
key-files:
  created:
    - apps/web/app/home/[account]/purchase-orders/download-template/route.ts
  modified: []
decisions:
  - "Used .safeParse() on the [account] param instead of the analog's .parse() to convert ZodError into a clean 400 instead of a try/catch-converted 500."
  - "Used .maybeSingle() instead of .single() on the slug lookup — .single() treats zero-rows as an error, which would conflate 'unknown slug' with 'DB error' at the catch boundary; .maybeSingle() lets us collapse zero-rows explicitly to 403."
  - "Slug-not-found and non-member responses are bit-for-bit identical (HTTP 403, body { error: 'Forbidden' }) — anti-enumeration per D-08 / threat T-34-08."
  - "Buffer body wrapped in a fresh Uint8Array(byteLength) (with .set()) instead of a zero-copy view of buffer.buffer because the Plan 01 generator returns Buffer<ArrayBufferLike>; NextResponse's BodyInit requires BufferSource which only accepts ArrayBufferView<ArrayBuffer> (strict ArrayBuffer, not the SharedArrayBuffer-inclusive ArrayBufferLike union). Single small (~10-20 KB) copy per download — negligible cost."
  - "Task 2 (checkpoint:human-verify) deferred to UAT — parallel worktree executors cannot pause for browser-based verification (worktree is force-removed on return). Code-level verification of every path documented below; manual end-to-end verification follows Phase 35 UI work."
metrics:
  duration: ~4 minutes 26 seconds (within plan budget)
  completed: 2026-04-23T03:33:52Z
---

# Phase 34 Plan 02: Template Download Route Handler Summary

`GET /home/[account]/purchase-orders/download-template` ships as an `enhanceRouteHandler`-wrapped route that authenticates the user, resolves the `[account]` slug to an account id, verifies team membership via the canonical `has_role_on_account` RPC, and only then invokes Plan 01's `generatePoTemplate()` — returning the `.xlsx` bytes with `Content-Type` / `Content-Disposition` / `Content-Length` / `Cache-Control: no-store`. Slug-not-found and non-member paths both collapse to HTTP 403 (anti-enumeration, D-08).

## Route Path + Status Codes Shipped

| Status | Path | Trigger | Body |
| --- | --- | --- | --- |
| 302 (upstream) | `/home/[account]/purchase-orders/download-template` | Unauthenticated request | Redirect to `/auth/sign-in` (handled by `enhanceRouteHandler({ auth: true })` middleware before handler body runs) |
| 400 | same | Zod safeParse fails (empty / >255-char slug) | `{ "error": "Invalid account parameter" }` |
| 403 | same | Slug not found in `accounts` table | `{ "error": "Forbidden" }` |
| 403 | same | `has_role_on_account` returns `false` | `{ "error": "Forbidden" }` |
| 500 | same | `has_role_on_account` RPC errors | `{ "error": "Failed to verify membership" }` |
| 500 | same | `generatePoTemplate()` throws | `{ "error": "Failed to generate template" }` |
| 200 | same | Authenticated team member | `.xlsx` bytes, see headers below |

## 200 Response Headers

| Header | Value |
| --- | --- |
| `Content-Type` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
| `Content-Disposition` | `attachment; filename="PO_Upload_Template_v1.xlsx"` |
| `Content-Length` | `<buffer.length>` (computed at runtime; ~10-20 KB based on Plan 01 smoke test) |
| `Cache-Control` | `no-store` |

## Logging Context

Every branch logs through `getLogger()` with context shape `{ name: 'po-template-generator', userId, accountSlug, ... }`:

| Path | Level | Message | Extra |
| --- | --- | --- | --- |
| Slug not found / query failed | `warn` | `Account slug not found or query failed` | `error: slugError` |
| Non-member | `warn` | `User is not a member of the requested account` | — |
| RPC failure | `error` | `has_role_on_account RPC failed` | `error: rpcError` |
| Generator failure | `error` | `Failed to generate PO template` | `error` |
| Success | `info` | `PO template generated successfully` | `bytes: buffer.length` |

ASVS L1 audit requirement (T-34-14) satisfied — every download attempt is recorded.

## Code-Level Verification (every plan grep done check satisfied)

- `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` exists — 132 lines.
- `enhanceRouteHandler` imported from `@kit/next/routes` and used to export `GET`.
- `auth: true` set in the second config arg.
- `paramsSchema = z.object({ account: z.string().min(1).max(255) })` declared at module top.
- `client.from('accounts').select('id').eq('slug', account).maybeSingle()` — slug lookup with anti-leak shape.
- `client.rpc('has_role_on_account', { account_id: accountRow.id })` — membership check via canonical RPC.
- 2 distinct `status: 403` branches (slug-not-found + non-member).
- 2 distinct `status: 500` branches (RPC failure + generator catch).
- `generatePoTemplate()` invoked exactly once, AFTER membership confirmation.
- All 4 required headers present on success path with the spec-exact values.
- `getLogger()` invoked once at handler top; ctx shape matches `{ name: 'po-template-generator', userId, accountSlug }`.
- `pnpm --filter web exec tsc --noEmit` (run via `npx tsc --noEmit` from `apps/web`): zero new errors. The 5 remaining errors all live in `apps/web/app/home/[account]/charge-templates/` and are explicitly out of scope per the orchestrator's parallel_execution notes.
- ESLint on the new route: zero warnings / errors.

## Threat Model Coverage Confirmed

| Threat ID | Status | Where mitigated in shipped code |
| --- | --- | --- |
| T-34-05 (Spoofing — unauthenticated download) | Mitigated | `enhanceRouteHandler({ auth: true })` — line 18 + 130. |
| T-34-06 (Tampering — pathological slug) | Mitigated | `paramsSchema.safeParse(params)` returns 400 on invalid input — lines 14-29. |
| T-34-07 (Cross-tenant URL sharing) | Mitigated | `has_role_on_account` RPC under `auth.uid()` returns false for non-members; 403 before buffer build — lines 63-85. |
| T-34-08 (Slug enumeration) | Mitigated | Both unknown-slug (line 52) and non-member (line 79) paths return identical `{ error: 'Forbidden' }` HTTP 403 body. |
| T-34-09 (Cached bytes) | Mitigated | `Cache-Control: no-store` header on success path — line 115. |
| T-34-10 (Error message leakage) | Mitigated | 500 returns neutral body; details only logged server-side — lines 122-126. |
| T-34-11 / T-34-12 (DoS) | Accepted | No per-endpoint rate limit; relies on global middleware. Per plan. |
| T-34-13 (Elevation of privilege) | Mitigated | `user.id` only ever sourced from `enhanceRouteHandler` JWT — no body / query injection vector. |
| T-34-14 (Audit / repudiation) | Mitigated | Every branch logs via `getLogger()` with consistent ctx shape. |

## Cross-Tenant URL-Sharing Attack Confirmation (Code-Level)

The plan's success criterion "cross-tenant URL paste returns 403" is enforced by the same code path as T-34-07 + T-34-08: the `has_role_on_account` RPC runs under the calling user's `auth.uid()`, so user A pasting tenant-b's URL exercises exactly the non-member branch at lines 79-85, which returns the same `{ error: 'Forbidden' }` 403 as the unknown-slug branch at lines 52-61. There is no code path that builds the buffer for a non-member. End-to-end browser confirmation is captured in the Deferred UAT section below.

## Deferred UAT — Manual End-to-End Verification

Task 2 of the plan was a `checkpoint:human-verify` requiring a live dev server (`pnpm --filter web dev`) and a browser walking 5 scenarios + a cross-tenant attack test + an optional 500-path injection. **Parallel worktree executors cannot pause for human eyes** (the worktree is force-removed on agent return; any uncommitted state is lost), and the orchestrator's `_auto_chain_active` flag is `false` so the auto-approve path is not active either.

Following the same pattern Plan 01 used for its Task 3 visual checkpoint, this plan defers manual UAT to the post-merge phase where Phase 35 will add the "Download Template" button that exercises this route. The UAT script for the maintainer / test pilot is verbatim from the plan:

1. **Unauthenticated request** — incognito `curl -v "http://localhost:3000/home/anything/purchase-orders/download-template"` -> expect 302 to `/auth/sign-in`.
2. **Authenticated non-member** — sign in as user A (tenant-a), navigate to `/home/tenant-b/purchase-orders/download-template` -> expect 403 `{"error":"Forbidden"}` + warn-level `User is not a member of the requested account` log line.
3. **Unknown slug** — `/home/does-not-exist/purchase-orders/download-template` -> expect identical 403 to (2).
4. **Happy path** — sign in as a real Lovisa-tenant member, navigate to `/home/<real-slug>/purchase-orders/download-template` -> downloads `PO_Upload_Template_v1.xlsx`. Verify Network tab carries the 4 headers above; open in Excel + Numbers and walk Plan 01's Task 3 visual checklist (banner, headers, fills, formula, instructions, legend); type `10` in L3, `2.5` in M3, expect O3 = `25.00`.
5. **Cross-tenant URL paste** — same as (2), via paste rather than navigation. Expect 403.
6. **Optional 500 path** — temporarily add `throw new Error('test')` at top of `generatePoTemplate`, reload as valid member, expect 500 `{"error":"Failed to generate template"}` + `Failed to generate PO template` error log with stack. Restore generator.

This UAT is tracked alongside Plan 01's deferred ARGB / visual UAT (Plan 01 SUMMARY "Drift Flagged During Smoke Test" section).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking issue] Strict TypeScript / NextResponse BodyInit type mismatch on Buffer body**
- **Found during:** Task 1 verification (`npx tsc --noEmit` from `apps/web`).
- **Issue:** Passing the Plan 01 generator's `Buffer` directly to `new NextResponse(buffer, ...)` failed with `TS2345: Argument of type 'Buffer<ArrayBufferLike>' is not assignable to parameter of type 'BodyInit | null | undefined'`. Root cause: `Buffer.from(arrayBuffer)` in the generator returns `Buffer<ArrayBufferLike>`, which is not assignable to `BufferSource` because `BufferSource = ArrayBufferView<ArrayBuffer> | ArrayBuffer` requires the strict `ArrayBuffer` type (not the `ArrayBufferLike` union that includes `SharedArrayBuffer`). The existing `apps/web/app/api/admin/documents/[id]/download/route.ts` analog avoids this because `Blob.arrayBuffer()` returns `ArrayBuffer`, narrowing the resulting Buffer's generic.
- **Fix:** Copy the buffer into a fresh `new Uint8Array(buffer.byteLength); body.set(buffer)` view at the route boundary. The fresh Uint8Array's underlying buffer is a strict `ArrayBuffer`, satisfying `BufferSource`. Single small (~10-20 KB) copy per download — negligible cost. Documented inline.
- **Files modified:** `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` (only — generator left untouched per Plan 01 contract).
- **Commit:** `b13baecb` (incorporated into Task 1 commit before final verification).

**2. [Rule 3 — Blocking issue] Task 2 (checkpoint:human-verify) is not actionable in a parallel worktree**
- **Found during:** Task 2.
- **Issue:** Same constraint Plan 01 hit at its Task 3 — parallel worktree executors cannot pause for browser-based verification, and the orchestrator force-removes the worktree on return. The plan's Task 2 requires a live dev server and 6 browser scenarios.
- **Fix:** Code-level verification (every grep `done` check) plus the threat-model-coverage table above stands in for end-to-end browser walk; UAT script for the maintainer is documented in the "Deferred UAT" section above. Mirrors the Plan 01 Task 3 deferral.
- **Files modified:** None.
- **Commit:** None (documentation-only deferral).

### Authentication Gates

None — this plan ships pure code. No new auth flows, no API keys, no env reads.

## Drift Flagged for Phase 35 / UAT

- **Visual UAT (carried forward from Plan 01):** Plan 01's ARGB shade choices and sheet-name defaults remain pending visual diff against the Linear `PO_Upload_Template_v1.xlsx` reference. The Plan 02 happy path is the easiest place to surface that drift — once Phase 35 adds the "Download Template" button, every UAT click also exercises the Plan 01 visual checklist.
- **Optional 500-path test (step 6 of UAT):** Should be exercised once during Phase 35 UAT to confirm the catch + log + neutral body wiring; trivial to verify with a one-line generator throw.

## Commits in This Plan

| Task | Commit | Subject |
| --- | --- | --- |
| 1 | `b13baecb` | `feat(34-02): add GET /download-template route handler with auth and membership check` |
| 2 | (none) | Checkpoint deferred to UAT — see "Deferred UAT" section above. |

## Self-Check

- `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` — FOUND (132 lines).
- Commit `b13baecb` — FOUND in `git log`.
- Route exports `GET` — FOUND.
- `enhanceRouteHandler` import + use — FOUND (2 occurrences as expected: import + invocation).
- `auth: true` config — FOUND.
- `paramsSchema = z.object({ account: z.string().min(1).max(255) })` — FOUND.
- `.from('accounts').select('id').eq('slug', account).maybeSingle()` — FOUND.
- `client.rpc('has_role_on_account', ...)` — FOUND (line 63-66).
- 2 `status: 403` branches — FOUND.
- 2 `status: 500` branches — FOUND.
- All 4 success headers — FOUND with spec-exact values.
- `getLogger()` + `name: 'po-template-generator'` + `userId:` + `accountSlug:` — FOUND.
- Typecheck zero new errors on the route — CONFIRMED (only pre-existing charge-templates errors remain, out of scope).
- ESLint zero errors on the route — CONFIRMED.

## Self-Check: PASSED
