---
phase: 36
slug: upload-page-route-empty-dropzone
status: verified
threats_open: 0
asvs_level: 1
created: 2026-04-25
---

# Phase 36 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail for the permission-gated PO upload page (Plan 01) and its planned Playwright e2e coverage (Plan 02 — deferred to TRZ-41).

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| unauthenticated browser → `/home/[account]/purchase-orders/upload` | untrusted request crosses into authenticated area; middleware enforces auth | session cookie |
| authenticated user → server component | user identity known; permission check (`purchase_orders.manage`) gates the route | `auth.uid()`, account slug |
| user file-picker / drag-drop → client component | untrusted file reference enters the browser; filename + MIME + size attacker-controllable | filename, MIME, size (bytes never read this phase) |
| client component → Phase 34 `/download-template` route | same-origin GET navigation triggered by toast action | `accountSlug` (server-validated) |
| Playwright runner → running dev server (Plan 02 — deferred) | test spawns real browser, navigates real URLs | random test emails, fixture file bytes |

---

## Threat Register

| Threat ID | Category | Component | Disposition | Mitigation | Status |
|-----------|----------|-----------|-------------|------------|--------|
| T-36-01 | Elevation of Privilege | `upload/page.tsx` — unauthenticated request | mitigate | `requireUserInServerComponent()` at `apps/web/app/home/[account]/purchase-orders/upload/page.tsx:30` redirects to `/auth/sign-in` before any RPC; middleware also redirects unauth users globally | closed |
| T-36-02 | Elevation of Privilege | `upload/page.tsx` — auth user without `purchase_orders.manage` | mitigate | `client.rpc('has_permission', { permission_name: 'purchase_orders.manage' })` at `upload/page.tsx:32-36`; `redirect(\`/home/${accountSlug}/purchase-orders\`)` at line 40 fires before any UI ships | closed |
| T-36-03 | Information Disclosure | Silent redirect leaks permission state | accept | Silent redirect (no toast, no flash) is intentional UX per D-02; matches project convention | closed |
| T-36-04 | Tampering | `accountSlug` forging to target another account | mitigate | RLS `accounts_read` policy in `apps/web/supabase/schemas/05-memberships.sql` restricts `.select()` visibility; `upload/page.tsx:20-27` returns null for inaccessible slugs and `throw new Error('Account not found')` fires before any RPC | closed |
| T-36-05 | Information Disclosure | Account enumeration via thrown-error vs silent-redirect branches | accept | Slugs are team-workspace-scoped (not globally guessable); pattern matches `purchase-orders/page.tsx:25` | closed |
| T-36-06 | Tampering | Malicious `.xlsx` (macros / XXE / zip-bomb) | accept | Phase 36 reads no file bytes — only `console.log(file.name)`; no attack surface this phase. Phase 37 parser must add its own threat model | closed |
| T-36-07 | Tampering | Malicious filename (e.g. `<script>alert(1)</script>.xlsx`) | mitigate | Filename only flows to `console.log` at `po-upload-page.tsx:69`; all three toast messages (lines 35, 49, 63) use static string literals; no DOM rendering of filename | closed |
| T-36-08 | Elevation of Privilege | Open-redirect via `window.location.href` in wrong-type toast action | mitigate | Redirect target hardcoded at `po-upload-page.tsx:53` as `/home/${accountSlug}/purchase-orders/download-template`; `accountSlug` is server-validated prop from `upload/page.tsx` (already passed RLS lookup) | closed |
| T-36-09 | Denial of Service | Multi-GB file exhausts client memory | mitigate | `file.size > MAX_FILE_SIZE (10_485_760)` check at `po-upload-page.tsx:61` runs before processing; `fileInputRef.current.value = ''` reset on all four code paths (lines 36, 57, 64, 70) | closed |
| T-36-10 | Information Disclosure | `console.log(file.name)` leaks filenames into DevTools | accept | Client-side only; filenames not sensitive (user uploaded intentionally); D-14 explicitly accepts; Phase 40 will remove the log when parser wiring lands | closed |
| T-36-11 | Spoofing | Non-`.xlsx` file with spoofed extension/MIME | mitigate (partial) | `ALLOWED_EXTENSIONS = ['.xlsx']` and single MIME type at `po-upload-page.tsx:12-15` with OR-logic acceptance at lines 44-47; legacy `.xls` and `application/vnd.ms-excel` absent. Phase 36 reads no bytes so spoofed file cannot cause harm. **Phase 37 parser MUST validate XLSX magic bytes (`PK\x03\x04`)** — tracked below | closed |
| T-36-02-01 | Tampering | Test fixture files persist in OS temp dir (Plan 02) | accept (deferred) | Plan 02 e2e files (`apps/e2e/tests/purchase-orders/po-upload-page.{po,spec}.ts`) deferred post-go-live to TRZ-41 per `.planning/deferred-items.md`. Mitigation (`fs.unlinkSync(fixturePath)`) is designed but unimplemented. Residual risk already accepted by T-36-02-03. Re-verify when TRZ-41 lands | closed |
| T-36-02-02 | Information Disclosure | Test logs leak seeded emails/passwords (Plan 02) | accept | Bootstrap uses random UUID-based emails and hardcoded test password `'testingpassword'` — non-sensitive; CI artifact retention handles secret redaction | closed |
| T-36-02-03 | Denial of Service | Fixture files fill `/tmp` over time (Plan 02) | accept | Files <100 bytes each; OS tmp cleanup handles long-term eviction | closed |
| T-36-02-04 | Elevation of Privilege | Tests bypass auth via bootstrap helper (Plan 02) | accept | Bootstrap helpers test-only (under `apps/e2e/tests/setup/`); not imported by production code | closed |

*Status: open · closed*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-36-01 | T-36-03 | Permission state inferrable from redirect-vs-404 behavior; intentional UX per D-02 | Product | 2026-04-25 |
| AR-36-02 | T-36-05 | Slug-existence enumeration possible via differing error branches; slugs are team-scoped, not globally guessable | Product | 2026-04-25 |
| AR-36-03 | T-36-06 | Malicious file bytes accepted by dropzone without content validation; Phase 36 never reads bytes — Phase 37 parser MUST add magic-byte validation | Engineering | 2026-04-25 |
| AR-36-04 | T-36-10 | Filename logged to DevTools console; client-side only, not transmitted; Phase 40 removes log | Engineering | 2026-04-25 |
| AR-36-05 | T-36-02-01 | Temp fixture cleanup mitigation deferred with Plan 02 e2e files (TRZ-41); residual risk overlaps with AR-36-07; re-verify when TRZ-41 lands | Engineering | 2026-04-25 |
| AR-36-06 | T-36-02-02 | Test credentials visible in CI logs; non-sensitive (random emails, test password) | Platform | 2026-04-25 |
| AR-36-07 | T-36-02-03 | Temp fixture files accumulate in `/tmp` on repeated test runs; <100 bytes each, OS cleanup | Engineering | 2026-04-25 |
| AR-36-08 | T-36-02-04 | Bootstrap helper grants test users elevated roles; helpers not importable by production code | Engineering | 2026-04-25 |

---

## Phase 37 Dependency (Tracked)

T-36-11 is mitigated only partially in Phase 36 because file bytes are never read. Phase 37 (parser-extract) MUST validate XLSX magic bytes (`PK\x03\x04` ZIP header) before parsing. Failure to add this control converts T-36-11 from accepted-partial to OPEN in Phase 37.

T-36-06 (malicious-bytes acceptance) similarly converts to a real threat in Phase 37 — XXE, formula injection, and zip-bomb mitigations must be designed there.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-04-25 | 15 | 15 | 0 | gsd-security-auditor |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-04-25
