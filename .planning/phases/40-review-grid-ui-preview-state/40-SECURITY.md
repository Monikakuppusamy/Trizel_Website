---
phase: 40
slug: review-grid-ui-preview-state
status: verified
threats_open: 0
asvs_level: 1
created: 2026-04-25
---

# Phase 40 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

Phase 40 introduces the PO upload preview UI: a server action wrapper around the Phase 39 parser, a row-grouped preview-table client component, and the page wiring that connects the two. Code review CR-01 and WR-02 hardened the original plan by adding `enhanceAction`, server-side `has_permission` re-verification, server-side size cap via Zod, and structured logging.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| browser → server action (`parsePoUploadAction`) | Authenticated client invokes the server action via Next.js RPC, transporting `{ accountId: uuid, file: File }` through `enhanceAction` Zod validation. | User-supplied `.xlsx` binary (≤ 10 MiB) + tenant accountId |
| server action → `xlsx` library | Validated `Buffer` is passed into `parsePoUpload(buffer)` (Phase 39, frozen) which calls `XLSX.read()`. | In-memory binary buffer (transient, not persisted) |
| server action → Supabase RPC | Permission gate calls `has_permission(user.id, accountId, 'purchase_orders.manage')` before parser allocates. | userId + accountId (no PII beyond auth context) |
| server-action result → client component state | Discriminated-union `{success: true, pos: ParsedPo[]} \| {success: false, error: enum}` drives table render and toast copy. | Parsed PO header/line-item text (cell values) — rendered as JSX text children |

---

## Threat Register

| Threat ID | Category | Component | Disposition | Mitigation | Status |
|-----------|----------|-----------|-------------|------------|--------|
| T-40-01 | Spoofing | unauthenticated client invocation of `parsePoUploadAction` | mitigate | Defense-in-depth: (1) `upload/page.tsx:32-40` enforces `has_permission('purchase_orders.manage')` and redirects on false; (2) action itself wraps with `enhanceAction({ auth: true, schema: ParsePoUploadSchema })` and re-verifies `has_permission` server-side at `po-upload-page-actions.ts:91-111`. CR-01 fix. | closed |
| T-40-02 | Tampering | malicious `.xlsx` exploiting `xlsx` library (prototype-pollution / billion-laughs / zip-bomb) | accept | Library-level concern — not introduced by this phase. Pre-existing surface from Phase 33/37 (`extractPoRows`). Buffer is read in-memory, file is never persisted. Re-evaluate on next SCA scan flagging `xlsx@*`. | closed |
| T-40-03 | Denial of Service | oversized `.xlsx` consuming server memory during `Buffer.from(await file.arrayBuffer())` | mitigate | Defense-in-depth: (1) client-side cap `MAX_FILE_SIZE = 10_485_760` (10 MiB) at `po-upload-page.tsx:26`; (2) **server-side** Zod refinement at `po-upload-page-actions.ts:31-38` rejects `file.size > MAX_UPLOAD_BYTES` BEFORE `Buffer.from` allocates. WR-02 fix. | closed |
| T-40-04 | Information Disclosure | parser-internal error messages (paths, stack traces) leaking to client via thrown errors | mitigate | Wrapper at `po-upload-page-actions.ts:122-138` catches all throws; `err.message` is read for branching only and never returned. Client receives only the 3-value enum `'invalid_xlsx' \| 'empty_workbook' \| 'forbidden'`. Toast copy is hardcoded client-side. | closed |
| T-40-05 | Repudiation | absence of audit log for parse attempts | mitigate | CR-01 fix added structured logging via `getLogger()` at `po-upload-page-actions.ts:87,101,109,117,129,136`. Each invocation logs `{ name, userId, accountId }` with `info` on success (incl. `poCount`, `bytes`), `warn` on parse failure / forbidden, `error` on RPC failure. Originally accepted; now actively mitigated. | closed |
| T-40-06 | Elevation of Privilege | tenant-foreign authenticated user URL-crafting an action POST | mitigate | Server-side `has_permission(user.id, accountId, 'purchase_orders.manage')` RPC at `po-upload-page-actions.ts:91-111` rejects with `'forbidden'` enum. Closes the cross-tenant invocation gap that the upstream page-level gate alone could not. CR-01 fix. | closed |
| T-40-07 | Tampering | XSS via parsed cell values rendered into JSX (`PoPreviewTable`) | mitigate | React's default JSX text-content escaping handles all cell renders. `po.header.store_name`, `err.message`, `w.message`, `displayPoNumber` are text children of `<td>` elements. No `dangerouslySetInnerHTML` (verified: 0 matches in `apps/web/app/home/[account]/purchase-orders/`). | closed |
| T-40-08 | Information Disclosure | sensitive cell content (supplier names, store numbers) shown to user without entitlement | accept | Upstream RLS on `purchase_orders` and `po_line_items` plus page-level `has_permission` gate guarantee any user reaching this component has read/write entitlement to the rendered data within their team account. Component cannot leak data beyond what the RLS-gated parser already returned. | closed |
| T-40-09 | Spoofing | client invocation by unauthenticated user (Plan 03 wiring path) | mitigate | Same chain as T-40-01: client component is hosted only on the gated `/upload` page; the action it calls enforces `auth: true` + permission check itself. Defense-in-depth verified end-to-end. | closed |
| T-40-10 | Information Disclosure | parser-internal error messages reaching user via toast | mitigate | Client toast copy at `po-upload-page.tsx` is hardcoded per enum value (`"This file isn't a valid .xlsx"` / `"The file appears empty or corrupted"`); never reads `result.error.message`. The action contract guarantees only enum values cross the boundary (T-40-04). | closed |
| T-40-11 | Tampering | client manipulating `parsedPos` state in DevTools to enable disabled `Confirm Upload` | accept | Confirm gate (`disabled={isBlocked \|\| isParsing}`) is UX, not a security boundary. In Phase 40 the button's `onClick` is intentionally unbound — clicking does nothing. Phase 41's `confirmPoUpload` server action MUST server-side-validate `pos[].errors.length === 0` before persisting; that is Phase 41's threat surface. Documented hand-off. | closed |
| T-40-12 | Denial of Service | repeated upload + Cancel + re-drop loop | accept | (1) 10 MiB upstream cap (T-40-03). (2) `useTransition`-backed `isParsing` plus `if (isParsing) return` gate at `po-upload-page.tsx:49,87` serializes parses per client. (3) WR-01 fix added `requestIdRef` generation counter so stale results no-op rather than mutate state. (4) No persistent server state — parses are in-memory and complete sub-second. No new vector beyond pre-existing endpoint surface. | closed |
| T-40-13 | Information Disclosure | XSS via interpolated values in toast onClick / page JSX | mitigate | (1) React JSX escaping covers all parsed-content renders. (2) WR-03 fix replaced `window.location.href = ...` with a programmatic `<a>` element using `link.href = ...` (DOM-property assignment, not innerHTML) — `accountSlug` interpolation is safe. (3) `accountSlug` is passed as a prop from a server-side route loader that resolves it through the typed `accounts` table — not user-controlled at the action boundary. | closed |

*Status: open · closed*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-40-01 | T-40-02 | `xlsx` library historical CVEs (prototype-pollution, billion-laughs, zip-bomb) are library-level concerns. Phase 40 introduces no new attack surface beyond what Phase 33/37's `extractPoRows` already accepts — the parser is Phase 39 frozen code. Mitigation owner: dependency SCA. Re-evaluate when next SCA scan flags `xlsx@*` or library is replaced. | Phase 40 review (2026-04-25) | 2026-04-25 |
| AR-40-02 | T-40-08 | Sensitive cell content (supplier names, store numbers) is gated upstream by RLS on `purchase_orders` / `po_line_items` plus the page-level `has_permission('purchase_orders.manage')` check. Any user reaching the preview already holds entitlement to the rendered data. No exfil path beyond the user's own session. | Phase 40 plan (2026-04-25) | 2026-04-25 |
| AR-40-03 | T-40-11 | The disabled-Confirm gate is a UX hint, not a security boundary. Phase 40's Confirm button has no `onClick` (unbound — clicking does nothing). Server-side validation belongs in Phase 41's `confirmPoUpload` action, which is required to re-validate `pos[].errors.length === 0` before persisting. This boundary is owned by Phase 41's threat model, not Phase 40. | Phase 40 plan (2026-04-25) | 2026-04-25 |
| AR-40-04 | T-40-12 | Repeated upload/Cancel cycles cannot escalate beyond the 10 MiB per-request memory cap (T-40-03). `useTransition` + `requestIdRef` (WR-01) serialize parses per client and discard stale results. No persistent state on the server. A determined user can already spin any server endpoint; this is not a new vector. | Phase 40 review (2026-04-25) | 2026-04-25 |

*Accepted risks do not resurface in future audit runs.*

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-04-25 | 13 | 13 | 0 | gsd-secure-phase (Claude) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-04-25
