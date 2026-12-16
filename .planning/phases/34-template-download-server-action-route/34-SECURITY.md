---
phase: 34
slug: template-download-server-action-route
status: verified
threats_open: 0
asvs_level: 1
created: 2026-04-23
---

# Phase 34 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
>
> Verified by `gsd-security-auditor` on 2026-04-23. All 14 STRIDE threats closed (10 mitigate verified in shipped code, 4 accept verified consistent with code).

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| browser → route handler | Untrusted HTTP — session cookie, `[account]` slug path segment, request headers | session JWT + slug string |
| route handler → Supabase (RLS-backed) | User-scoped Supabase client; every query under `auth.uid()`; `has_role_on_account` RPC is the membership-enforcement point | account_id, user_id (auto-bound) |
| route handler → generator (in-process) | Internal call; pure function (no DB / env / logger); generator has no trust boundary of its own | none — config-driven only |

---

## Threat Register

### Plan 01 — `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts`

| Threat ID | Category | Component | Disposition | Mitigation | Status |
|-----------|----------|-----------|-------------|------------|--------|
| T-34-01 | Tampering | Build-time supply chain | mitigate | `apps/web/package.json:76` pins `exceljs ^4.4.0`; no additional xlsx-parsing deps added by Phase 34 | closed |
| T-34-02 | Information Disclosure | `generatePoTemplate()` | accept | `po-template-generator.ts:1-10` imports only `server-only`, `exceljs`, and static config — no user-data sources. Bytes are config-driven and identical for every authenticated caller. Nothing to disclose. | closed |
| T-34-03 | Denial of Service | `generatePoTemplate()` | accept | `BLANK_ROW_COUNT` defaults to 20 (line 75); route calls `generatePoTemplate()` with no args (`route.ts:89`), so user input cannot influence row count. Build is O(1) in user input. | closed |
| T-34-04 | Repudiation / Audit | `generatePoTemplate()` | accept | Generator carries zero `getLogger` calls (verified). Audit trail lives at the HTTP boundary — see T-34-14. ASVS L1 satisfied. | closed |

### Plan 02 — `apps/web/app/home/[account]/purchase-orders/download-template/route.ts`

| Threat ID | Category | Component | Disposition | Mitigation | Status |
|-----------|----------|-----------|-------------|------------|--------|
| T-34-05 | Spoofing | `GET /download-template` | mitigate | `route.ts:18,130` — `enhanceRouteHandler({ auth: true })` redirects unauthenticated callers to `/auth/sign-in` before handler body runs | closed |
| T-34-06 | Tampering | `[account]` slug param | mitigate | `route.ts:14-16,24-30` — `z.object({ account: z.string().min(1).max(255) }).safeParse(params)` returns 400 on invalid; slug then flows through parameterised `.eq('slug', account)` (auto-escaped) | closed |
| T-34-07 | Information Disclosure (cross-tenant) | `[account]` param vs. authenticated user | mitigate | `route.ts:44-48` resolves slug → account.id; `route.ts:63-66` calls `client.rpc('has_role_on_account', { account_id })`; `05-memberships.sql:113-131` confirms `auth.uid()` auto-binds on Postgres session; non-member 403 at `route.ts:79-85` BEFORE generator runs | closed |
| T-34-08 | Information Disclosure (slug enumeration) | slug→account lookup | mitigate | Both unknown-slug branch (`route.ts:57-60`) and non-member branch (`route.ts:81-84`) return identical `{error: 'Forbidden'}` 403 — bit-for-bit indistinguishable | closed |
| T-34-09 | Information Disclosure (cached bytes) | HTTP response | mitigate | `route.ts:115` sets `'Cache-Control': 'no-store'` on success response; prevents proxy/browser caching across auth boundaries | closed |
| T-34-10 | Information Disclosure (error leakage) | 500 error path | mitigate | `route.ts:122-126` catch returns neutral `{error: 'Failed to generate template'}` 500; error stack only via `logger.error({...ctx, error}, ...)` server-side | closed |
| T-34-11 | Denial of Service | `generatePoTemplate()` per request | accept | No per-endpoint rate limit (verified); relies on global middleware. Build latency <100ms, low-traffic route. | closed |
| T-34-12 | Denial of Service (RPC flood) | membership check | accept | Same posture as T-34-11; RPC is single indexed `accounts_memberships` lookup (`05-memberships.sql:117-131`) | closed |
| T-34-13 | Elevation of Privilege | Identity binding | mitigate | `route.ts:19,36` — `user.id` only sourced from `enhanceRouteHandler` JWT; RPC at `route.ts:63-66` passes only `account_id`; `auth.uid()` auto-bound on Postgres session. No body/query injection vector for identity. | closed |
| T-34-14 | Repudiation / Audit | download events | mitigate | `route.ts:20,34-38` — `getLogger()` ctx `{name: 'po-template-generator', userId, accountSlug}`; logged at every branch: slug-not-found warn (53-56), RPC error (69-72), non-member warn (80), success info+bytes (91-94), generator error (122). ASVS L1 satisfied. | closed |

*Status: open · closed*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-34-01 | T-34-02 | Generator emits no user/account data — template is config-driven and bytes are identical for every authenticated caller. There is nothing in the buffer worth disclosing. | Phase 34 plan author | 2026-04-23 |
| AR-34-02 | T-34-03 | `blankRowCount` parameter is not exposed across the trust boundary — the route handler calls `generatePoTemplate()` with no args, so the default 20 always applies. Build latency <100ms. | Phase 34 plan author | 2026-04-23 |
| AR-34-03 | T-34-04 | Audit at the HTTP boundary (T-34-14) is sufficient for ASVS L1 — generator is an implementation detail one layer below the audit-logged route. | Phase 34 plan author | 2026-04-23 |
| AR-34-04 | T-34-11 | Per-endpoint rate limit not required for this low-traffic, O(1)-build route. Global middleware rate limit applies. | Phase 34 plan author | 2026-04-23 |
| AR-34-05 | T-34-12 | RPC is cheap (single indexed lookup); same rate-limiting posture as T-34-11. | Phase 34 plan author | 2026-04-23 |

*Accepted risks do not resurface in future audit runs.*

---

## Unregistered Flags

Surfaced by the auditor but not part of the Phase 34 threat register — captured here for traceability:

- **Pre-existing `xlsx@^0.18.5` dependency** at `apps/web/package.json:98`. Not introduced by Phase 34 (so does not violate T-34-01's "do not add additional xlsx-parsing deps" constraint), but the codebase now ships both `exceljs` and `xlsx`. Recommend a separate audit to confirm `xlsx` is still required elsewhere; if not, remove to shrink the supply-chain attack surface.
- **Manual UAT deferrals** (per `34-01-SUMMARY.md` and `34-02-SUMMARY.md`): visual ARGB diff against the v1 Linear template, and live browser walk-through of unauth/non-member/member/cross-tenant paths. These are functional-verification deferrals, not new threat surface — code-level mitigations for T-34-05..T-34-14 are all in place. Cross-tenant URL-paste attack (security-critical) is enforced by the same code path as T-34-07 + T-34-08 and is closed at the code level; the deferred browser test is confirmatory, not load-bearing.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-04-23 | 14 | 14 | 0 | gsd-security-auditor (sonnet) — invoked via /gsd-secure-phase 34 |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-04-23
