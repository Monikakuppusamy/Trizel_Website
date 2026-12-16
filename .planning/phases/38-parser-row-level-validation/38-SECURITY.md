---
phase: 38
slug: parser-row-level-validation
status: verified
threats_open: 0
asvs_level: 1
created: 2026-04-24
---

# Phase 38 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| spreadsheet cell → `parseTemplateDate` | User-supplied cell values from Phase 37 xlsx read (`cellDates: true`) cross into the pure parser. Plan 01. | string \| Date \| unknown |
| Phase 37 RawRow → `validateRow` | Untrusted spreadsheet cell values (string \| number \| Date \| boolean \| undefined per Phase 37 contract) cross into validateRow. Plan 03. | RawRow.cells |
| `validateRow` → Phase 39 grouper | Trusted output: any non-null `parsed` is a fully-typed `PoTemplateRow`. Phase 41 UPSERT relies on this invariant. Plan 03. | ValidatedRow |

Plan 02 (rate-card refactor) introduces no new trust boundaries — the spreadsheet cell → parser boundary is identical to the one the original private `parseDate` already crossed.

---

## Threat Register

| Threat ID | Category | Component | Disposition | Mitigation | Status |
|-----------|----------|-----------|-------------|------------|--------|
| T-38-01 | Tampering | `parseTemplateDate` input | mitigate | Input is `unknown`; tagged-union return; non-string non-Date falls through to `{ value: null, error: 'Invalid date format' }`. Evidence: `apps/web/lib/utils/date-parse.ts:69` (signature), `:75` (null guard), `:82` (Date guard), `:90` (non-string guard), `:179` (default). | closed |
| T-38-02 | DoS | Regex engines in branch guards | mitigate | All regexes anchored `/^...$/` with bounded character classes; no nested quantifiers. Evidence: `apps/web/lib/utils/date-parse.ts:105, :117, :128, :169`. | closed |
| T-38-03 | Info Disclosure | Error message `'Invalid date format'` | accept | Static literal; no user-input echo. All 15 error return sites in `apps/web/lib/utils/date-parse.ts` use the literal string. | closed |
| T-38-04 | Elevation | Pure isomorphic util ambient context | accept | `apps/web/lib/utils/date-parse.ts` has no `'server-only'`, no fs/net/auth/supabase imports. Pure function. | closed |
| T-38-05 | Tampering | Refactored rate-card callsites | accept | Shared util is a strict superset of old `parseDate` accept-set (D-01). Evidence: `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts:5` (import), `:681-683` (adapter `return parseTemplateDate(dateString).value`); legacy private definitions removed. | closed |
| T-38-06 | Info Disclosure | Import path `~/lib/utils/date-parse` | accept | Build-time Next.js alias; no sensitive info encoded. | closed |
| T-38-07 | Tampering | Malformed cell values in `RawRow.cells` | mitigate | Typed coercer branched on `column.type`; strict numeric whitelists `POSITIVE_INTEGER_REGEX = /^\d+$/` and `NON_NEGATIVE_NUMBER_REGEX = /^\d+(\.\d+)?$/`; no eval/Function/Prototype access. Evidence: `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:12-13, :201, :225, :248, :313`. | closed |
| T-38-08 | Tampering | Prototype pollution via `parsed` literal | mitigate | Iteration over `PO_TEMPLATE_COLUMNS` (readonly const); key assignments use compile-time-known `column.key`; no `Object.assign(parsed, rawCells)`. Evidence: `po-upload-actions.ts:207, :244, :305, :357, :361`. | closed |
| T-38-09 | Info Disclosure | Error messages | accept | D-16 messages are static literals or derived from config (`stripRequiredMarker(column.header)`). Year-imputation warning interpolates `result.value.slice(0,4)` — parser output, never raw cell. No `${...value|cell|raw|trimmed}` reflection patterns. | closed |
| T-38-10 | DoS | Cell iteration | accept | `validateRow` iterates `PO_TEMPLATE_COLUMNS` (14 fixed entries); per-row cost O(14). Caller `parsePoUpload` (Phase 39) owns row-count bound. Evidence: `po-upload-actions.ts:207`. | closed |
| T-38-11 | Info Disclosure | Logs containing raw cell values | accept | `validateRow` has no logging calls; zero `getLogger()` and zero `console.log/warn/error` in `po-upload-actions.ts`. Future logging integration (Phase 41) is out of scope. | closed |

*Status: open · closed*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-38-01 | T-38-03 | Static error literal `'Invalid date format'` does not echo raw input. Phase 40 UI renders via `@kit/ui/trans` as plain text. | Phase 38 plan author | 2026-04-24 |
| AR-38-02 | T-38-04 | Pure isomorphic parser has no ambient context (no fs/net/auth/db). Intentionally no `'server-only'` directive. | Phase 38 plan author | 2026-04-24 |
| AR-38-03 | T-38-05 | Behavior-preserving refactor; shared util's accept-set is a strict superset of legacy `parseDate`. Existing rate-card fixtures continue to parse. | Phase 38 plan author | 2026-04-24 |
| AR-38-04 | T-38-06 | Build-time Next.js path alias only; no runtime exposure. | Phase 38 plan author | 2026-04-24 |
| AR-38-05 | T-38-09 | All error/warning messages are static literals or interpolate only computed safe values (`new Date().getFullYear()`, config headers). No raw cell value reflection — no XSS surface. | Phase 38 plan author | 2026-04-24 |
| AR-38-06 | T-38-10 | `validateRow` is bounded to 14 column iterations; row-count DoS bound is caller's responsibility (parsePoUpload, Phase 39). | Phase 38 plan author | 2026-04-24 |
| AR-38-07 | T-38-11 | `validateRow` has no logging calls; logging integration deferred to Phase 41 with explicit decision on cell-value redaction. | Phase 38 plan author | 2026-04-24 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-04-24 | 11 | 11 | 0 | gsd-security-auditor (sonnet) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-04-24
