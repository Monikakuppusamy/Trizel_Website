---
phase: 34-template-download-server-action-route
verified: 2026-04-23T00:15:00Z
status: verified
score: 5/5 must-haves verified (visual + live HTTP confirmed via human UAT 2026-04-23)
overrides_applied: 0
human_uat_resolution: "34-HUMAN-UAT.md — 3/3 required tests passed, optional 500-path skipped"
human_verification:
  - test: "Open /tmp/po-template-test.xlsx in Excel (Mac/PC) and Apple Numbers"
    expected: "File opens cleanly without warnings; Row 1 shows 3 banners (PO HEADER navy/white, LINE ITEM navy/white, CALCULATED grey/bold); Row 2 shows 15 bold headers; rows 3-22 have visually distinct yellow (required), green (optional), grey (Total) fills; typing 10 in L3 and 2.5 in M3 yields 25.00 in O3"
    why_human: "Visual fidelity (exact ARGB shades, banner appearance, freeze panes behavior, formula auto-evaluation) cannot be verified programmatically — must be inspected by a human eye. Smoke test confirms structural correctness."
  - test: "Visual diff against the v1 PO_Upload_Template_v1.xlsx Linear attachment"
    expected: "ARGB fill shades for required (yellow), optional (green), grey (calculated), and navy header match the v1 reference exactly; sheet names match; Instructions text matches v1 wording"
    why_human: "Generator currently uses placeholder ARGB values (FFFFF59D / FFC8E6C9 / FFBFBFBF / FF1F3864) and default sheet names because Task 2a checkpoint was resolved with 'use defaults'. UAT must confirm acceptable visual drift or trigger ARGB updates."
  - test: "End-to-end auth + download via dev server"
    expected: "Unauthenticated curl to /home/anything/purchase-orders/download-template -> 302 to /auth/sign-in. Authenticated user A on /home/tenant-b/... -> 403 {error:Forbidden} with warn log. Authenticated user A on /home/does-not-exist/... -> 403 (identical body, anti-enumeration). Authenticated member on /home/<own-slug>/... -> 200 with the 4 spec headers and downloads PO_Upload_Template_v1.xlsx"
    why_human: "Browser/cURL behavior against a live dev server (cookie handling, redirect following, header inspection in Network tab) cannot be exercised programmatically here. Code paths verified via grep + smoke test; live UAT required for ASVS L1 audit confirmation."
  - test: "500-path injection smoke check (optional)"
    expected: "Inject `throw new Error('test')` at the top of generatePoTemplate, reload as valid member, expect 500 {error:'Failed to generate template'} with logger.error stack trace logged but not returned in body"
    why_human: "Requires live process to observe logging side effects; trivial but worth one click during UAT."
---

# Phase 34: Template Download Server Action + Route Verification Report

**Phase Goal:** Property team users can fetch a freshly-generated, styled `PO_Upload_Template_v1.xlsx` over HTTP with all formatting (yellow/green/grey fills, dark navy header, section banner, pre-filled `Total` formula, Instructions + Legend sheets) applied — no static asset, the template is built in memory from `PO_TEMPLATE_COLUMNS`.
**Verified:** 2026-04-22T22:45:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (ROADMAP Success Criteria + PLAN must_haves merged)

| #   | Truth   | Status     | Evidence       |
| --- | ------- | ---------- | -------------- |
| 1   | GET /home/[account]/purchase-orders/download-template by an authenticated team member returns HTTP 200 with `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` and `Content-Disposition: attachment; filename="PO_Upload_Template_v1.xlsx"`. | VERIFIED (code) / human-needed (live HTTP) | `route.ts:106-117` — `new NextResponse(body, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="PO_Upload_Template_v1.xlsx"', 'Content-Length': buffer.length.toString(), 'Cache-Control': 'no-store' } })`. Live HTTP confirmation deferred to human verification. |
| 2   | Downloaded file opens in Excel/Numbers; 14 input columns + 1 calculated Total column with `=IF(Lx="","",Lx*Mx)` formula pre-filled in 20 blank data rows. | VERIFIED | Smoke test runs and passes (10514 bytes valid XLSX/ZIP signature). `unzip -p sheet1.xml` shows exactly 20 formulas: `IF(L3="","",L3*M3)` through `IF(L22="","",L22*M22)`. SharedStrings show all 14 PO_TEMPLATE_COLUMNS headers + Total. Excel/Numbers visual open is human-needed. |
| 3   | Required cells render yellow, optional green, Total grey — visually distinguishable. | VERIFIED (structural) / human-needed (visual) | styles.xml contains all 4 ARGB constants: `FFFFF59D` (yellow), `FFC8E6C9` (green), `FFBFBFBF` (grey), `FF1F3864` (navy), `FFFFFFFF` (white). Generator code at `po-template-generator.ts:138-142` writes `col.required ? FILL_REQUIRED : FILL_OPTIONAL` per cell and grey fill on Total per row at `:154-158`. Visual distinguishability against v1 reference deferred to UAT (placeholder ARGBs). |
| 4   | Workbook contains Instructions and Legend sheets. | VERIFIED | workbook.xml shows three worksheets: `Template`, `Instructions`, `Legend`. Generator produces all three at lines 81, 172, 230. Instructions sheet enumerates each PO_TEMPLATE_COLUMN with required/optional/type-format guidance + 3-step upload workflow + error handling. Legend sheet has 3 swatches. |
| 5   | Unauthenticated or non-member requests are rejected BEFORE buffer build. | VERIFIED (code) / human-needed (live HTTP) | `route.ts:18,130` wraps handler in `enhanceRouteHandler({ auth: true })` — `packages/next/src/routes/index.ts:96-105` redirects unauthenticated requests via `requireUser` BEFORE the handler body executes. `route.ts:44-85` resolves slug→id then calls `has_role_on_account` RPC; non-member and unknown-slug both collapse to identical 403 (`{error:'Forbidden'}`) BEFORE the `generatePoTemplate()` call at line 89. Live request walkthrough is human-needed. |

**Score:** 5/5 truths code-verified — visual + live-HTTP human verification still required.

### PLAN Plan-01 Truths (additional generator-internals invariants)

| #   | Truth   | Status     | Evidence       |
| --- | ------- | ---------- | -------------- |
| G1  | `generatePoTemplate()` returns Promise<Buffer> with valid .xlsx bytes. | VERIFIED | Smoke test asserts `Buffer.isBuffer(buf)` and PK\x03\x04 ZIP magic at offsets 0-3. |
| G2  | Banner row 1 + header row 2 + 20 blank data rows starting row 3. | VERIFIED | Generator loop `firstDataRow=3, lastDataRow=2+blankRowCount` (line 129-130). Sheet1.xml shows rows 1-22. |
| G3  | Exactly 14 input columns + 1 Total column, in PO_TEMPLATE_COLUMNS order. | VERIFIED | `PO_TEMPLATE_COLUMNS.forEach((col, i) => sheet.getCell(colLetter(i+1)+'2'))` writes 14 headers; TOTAL_COL_INDEX=15 writes 'Total' header. SharedStrings confirm exact header strings + order. |
| G4  | Per-row Total formulas of form `=IF(L<n>="","",L<n>*M<n>)` for rows 3..22. | VERIFIED | All 20 formulas observed in sheet1.xml: `IF(L3="","",L3*M3)` ... `IF(L22="","",L22*M22)`. exceljs auto-prepends '=' on serialize. |
| G5  | Workbook contains Instructions + Legend sheets. | VERIFIED | workbook.xml lists 3 sheets: Template, Instructions, Legend. |
| G6  | Generator is pure; module starts with `import 'server-only'`. | VERIFIED | Line 1: `import 'server-only';`. Grep for `getLogger\|getSupabaseServerClient\|process\.env` in generator returns 0 matches. |
| G7  | Banner column letters derived from PO_HEADER_KEYS.length / LINE_ITEM_KEYS.length; no hardcoded `'A1:H1'` / `'I1:N1'` / `'O1'` literals. | VERIFIED | Lines 84-86 compute ranges via `colLetter(PO_HEADER_COL_COUNT)`. Grep for hardcoded ranges returns 0. (Inspected XLSX ranges A1:H1 / I1:N1 confirm correct derivation at runtime.) |

### PLAN Plan-02 Truths (route handler invariants)

| #   | Truth   | Status     | Evidence       |
| --- | ------- | ---------- | -------------- |
| R1  | Authenticated team member -> 200 with .xlsx bytes. | VERIFIED (code) | `route.ts:89` calls generator after membership check; `:106-117` returns NextResponse(body) with all 4 headers. |
| R2  | All 4 headers present (Content-Type / Content-Disposition / Content-Length / Cache-Control: no-store). | VERIFIED | All present at `route.ts:108-115`. Cache-Control: 'no-store' satisfies D-09. |
| R3  | Unauthenticated -> auth gate before generator. | VERIFIED | `enhanceRouteHandler({ auth: true })` redirects via requireUser BEFORE handler body. |
| R4  | Non-member -> 403 before generator. | VERIFIED | `route.ts:79-85` returns 403 before `generatePoTemplate()` call at :89. |
| R5  | Unknown slug -> 403 (not 404) — anti-enumeration. | VERIFIED | `route.ts:52-61` returns identical `{error:'Forbidden'}` body on slug-not-found. |
| R6  | Generator failure -> 500 with neutral body + structured log. | VERIFIED | `route.ts:118-127` catch block logs via `logger.error({...ctx, error}, 'Failed to generate PO template')` and returns `{error:'Failed to generate template'}` with status 500. |

### Required Artifacts

| Artifact | Expected    | Status | Details |
| -------- | ----------- | ------ | ------- |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts` | generatePoTemplate() + BLANK_ROW_COUNT + fill constants + exceljs-driven workbook build | VERIFIED | 252 lines, exports `generatePoTemplate`, `BLANK_ROW_COUNT`, `FILL_REQUIRED`, `FILL_OPTIONAL`, `FILL_CALCULATED`, `FILL_HEADER`, `FONT_HEADER_COLOR`. Imports from `./po-template-config` and `exceljs`. |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.smoke.test.ts` | Smoke test for generator output | VERIFIED | Two tests pass; produces 10514-byte XLSX with PK signature and supports blankRowCount override. |
| `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` | GET handler with auth, membership check, binary response | VERIFIED | 132 lines, exports `GET`. enhanceRouteHandler({ auth: true }), Zod safeParse, slug→id resolution, has_role_on_account RPC, dual-403 anti-enumeration, structured logging on every branch, 4 success headers. |
| `apps/web/package.json` | exceljs runtime dependency | VERIFIED | Line 76: `"exceljs": "^4.4.0"`. |

### Key Link Verification

| From | To  | Via | Status | Details |
| ---- | --- | --- | ------ | ------- |
| `po-template-generator.ts` | `po-template-config.ts` | named imports `PO_TEMPLATE_COLUMNS, PO_TEMPLATE_CALCULATED_COLUMNS, PO_HEADER_KEYS, LINE_ITEM_KEYS, REQUIRED_KEYS` | WIRED | Lines 5-11 import all 5 named exports; all are referenced in body (PO_HEADER_KEYS.length at :48, LINE_ITEM_KEYS at :49,51,52, REQUIRED_KEYS at :175, PO_TEMPLATE_COLUMNS at :110,135,189, PO_TEMPLATE_CALCULATED_COLUMNS at :118). |
| `po-template-generator.ts` | `exceljs` | default import `ExcelJS` | WIRED | Line 3: `import ExcelJS from 'exceljs'`. Used at :74, :81, :172, :230, :250. Package present at `apps/web/package.json:76`. |
| `route.ts` | `po-template-generator.ts` | named import `generatePoTemplate` | WIRED | Line 9: `import { generatePoTemplate } from '../_lib/server/po-template-generator'`. Invoked at :89 only AFTER membership check. |
| `route.ts` | `@kit/next/routes` | named import `enhanceRouteHandler` | WIRED | Line 5: `import { enhanceRouteHandler } from '@kit/next/routes'`. Used at :18 with `auth: true` config. |
| `route.ts` | `public.has_role_on_account` RPC | `client.rpc('has_role_on_account', { account_id })` | WIRED | Line 63-66 invokes the RPC; line 79-85 acts on the boolean result. |
| `route.ts` | `accounts` table | `.from('accounts').select('id').eq('slug', account).maybeSingle()` | WIRED | Lines 44-48. `.maybeSingle()` (not `.single()`) avoids conflating zero-rows with errors per planned design. |
| `route.ts` | `@kit/shared/logger` | `getLogger()` | WIRED | Line 6 import; line 20 invocation; logger used on warn/error/info paths at :53, :69, :80, :91, :122. |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `po-template-generator.ts` | `PO_TEMPLATE_COLUMNS`, `PO_HEADER_KEYS`, `LINE_ITEM_KEYS`, etc. | Static `as const` arrays from po-template-config (Phase 33) | Yes — 14 column entries with correct headers/required flags | FLOWING |
| `route.ts` | `accountRow.id` | DB query against `accounts` table (RLS-backed) | Yes — real Supabase query | FLOWING |
| `route.ts` | `hasRole` | RPC `has_role_on_account` | Yes — real RPC, RLS-enforced | FLOWING |
| `route.ts` | `buffer` | `generatePoTemplate()` call | Yes — smoke test confirms 10514-byte real XLSX | FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Generator produces valid XLSX bytes | `pnpm exec vitest run po-template-generator.smoke` | 2/2 tests passed; 10514-byte buffer with PK\x03\x04 magic | PASS |
| Workbook has exactly 3 worksheets named Template/Instructions/Legend | `unzip -p /tmp/po-template-test.xlsx xl/workbook.xml \| grep name=` | `name="Template"` `name="Instructions"` `name="Legend"` | PASS |
| Total column has 20 per-row formulas L3..L22 | `unzip -p sheet1.xml \| grep -c '<f>'` | 20 (one per blank data row) | PASS |
| All 4 ARGB fill constants present in styles.xml | `unzip -p styles.xml \| grep rgb=` | `FF1F3864` (navy), `FFBFBFBF` (grey), `FFC8E6C9` (green), `FFFFF59D` (yellow), `FFFFFFFF` (white) | PASS |
| Banner ranges A1:H1 + I1:N1 merged on row 1 | `unzip -p sheet1.xml \| grep mergeCell` | `A1:H1` and `I1:N1` (O1 is single cell, no merge needed) | PASS |
| All 14 PO_TEMPLATE_COLUMNS headers + Total in sharedStrings | `unzip -p sharedStrings.xml \| grep '<t>'` | All 14 headers + 'Total' + 3 banner labels (PO HEADER, LINE ITEM, CALCULATED) present | PASS |
| TypeScript compilation clean for phase 34 files | `pnpm exec tsc --noEmit \| grep download-template\|po-template-generator` | No errors on phase 34 files (pre-existing charge-templates errors out of scope) | PASS |
| Generator purity (no DB/env/logger calls) | grep `getLogger\|getSupabaseServerClient\|process\.env` in generator | 0 matches | PASS |
| No hardcoded banner ranges in generator | grep `'A1:H1'\|'I1:N1'\|'O1:O1'\|'O1'` in generator source | 0 matches (computed at runtime via colLetter()) | PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| TPLT-02 | 34-01-PLAN, 34-02-PLAN | "GET `/download-template` returns valid `.xlsx` bytes; opens in Excel/Numbers; 14 input cols + Total; yellow/green/grey fills applied." | SATISFIED | Code-level: route returns valid bytes with spec headers; smoke test confirms 10514-byte XLSX has 14 + Total cols and 4 ARGB fills present. Visual confirmation in Excel/Numbers is human_needed. |
| TPLT-03 | 34-01-PLAN | "Downloaded file contains Instructions + Legend sheets matching v1 template content." | SATISFIED (structural) / NEEDS HUMAN (content match) | Workbook.xml lists Instructions + Legend sheets. Instructions content auto-generated from PO_TEMPLATE_COLUMNS + D-06/D-07 default text (Task 2a 'use defaults' resolution). Wording match against v1 attachment is human_needed. |

No orphaned requirements: every Phase-34-mapped requirement (TPLT-02, TPLT-03) is claimed in at least one plan's `requirements` field and has implementation evidence.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| po-template-generator.ts | 23 | `// TODO: awaiting ARGB transcription from v1 template — UAT may surface drift` | Info | Documented per-plan as 'use defaults' acknowledgment. ARGB constants are real values, not stubs — all 4 fills observed in styles.xml. Visual drift is the only risk and is the documented human-verification item. |
| po-template-generator.ts | (none) | Stub returns / empty handlers / placeholder text | None | Generator emits real data flowing into the XLSX. |
| route.ts | (none) | Stub returns / placeholder text / unwired branches | None | Every branch logs + returns real status. |

### Human Verification Required

1. **Open `/tmp/po-template-test.xlsx` in Excel and Numbers**
   - **What to do:** Open the XLSX produced by the smoke test in Excel (Mac/PC) and Apple Numbers.
   - **Expected:** No file-open warnings; row 1 displays 3 merged banners (PO HEADER navy/white bold cols A-H, LINE ITEM navy/white bold cols I-N, CALCULATED grey bold col O); row 2 shows 15 bold center-aligned headers; rows 3-22 have visually distinct fills (yellow=required, green=optional, grey=Total); typing `10` in L3 and `2.5` in M3 yields `25.00` in O3; freeze pane keeps banner+header rows visible while scrolling.
   - **Why human:** Visual fidelity (exact ARGB shades, banner appearance, freeze pane behavior, formula auto-evaluation) cannot be verified programmatically — needs human eye.

2. **Visual diff against the v1 PO_Upload_Template_v1.xlsx Linear attachment (TRZ-13)**
   - **What to do:** Side-by-side compare the generated file against the v1 reference attachment.
   - **Expected:** ARGB fill shades match (or are acceptable variants); sheet names match; Instructions wording matches v1 wording.
   - **Why human:** Generator currently uses placeholder ARGB values (Task 2a 'use defaults'). UAT either confirms drift is acceptable or triggers a one-line ARGB constant update.

3. **End-to-end auth + download via dev server (5 ROADMAP SC scenarios + cross-tenant attack)**
   - **What to do:** Start `pnpm --filter web dev`, then walk: (a) incognito curl -> 302 to /auth/sign-in; (b) signed-in user A on `/home/<other-tenant>/purchase-orders/download-template` -> 403 `{error:'Forbidden'}` + warn log; (c) `/home/does-not-exist/...` -> identical 403; (d) signed-in member -> 200 download with all 4 spec headers; (e) cross-tenant URL paste -> 403.
   - **Expected:** All 5 scenarios behave per plan-02 spec; logs at every branch.
   - **Why human:** Live cookie/redirect/header behavior + Network tab inspection cannot be exercised programmatically. Code paths verified via grep but ASVS L1 audit confirmation is a human walkthrough.

4. **Optional: 500-path injection smoke check**
   - **What to do:** Temporarily add `throw new Error('test')` at the top of `generatePoTemplate`, reload as valid member.
   - **Expected:** 500 with neutral `{error:'Failed to generate template'}` body and `Failed to generate PO template` error logged with stack server-side.
   - **Why human:** Requires live process to observe logging side effects.

### Gaps Summary

No structural or wiring gaps were found. All 5 ROADMAP success criteria pass code-level verification; the smoke test confirms the generator produces a valid 10514-byte XLSX with:
- 3 worksheets named exactly `Template`, `Instructions`, `Legend`.
- 20 per-row Total formulas (rows 3-22) of form `IF(L<n>="","",L<n>*M<n>)`.
- All 4 ARGB fill constants (yellow `FFFFF59D`, green `FFC8E6C9`, grey `FFBFBFBF`, navy `FF1F3864`) present in styles.xml.
- Merged banner ranges `A1:H1` and `I1:N1` derived from PO_HEADER_KEYS.length / LINE_ITEM_KEYS.length (no hardcoded literals).
- 14 input column headers + Total in sharedStrings.

The route handler enforces:
- `enhanceRouteHandler({ auth: true })` redirects unauthenticated requests via `requireUser` BEFORE the handler body runs (verified in `packages/next/src/routes/index.ts:96-105`).
- Slug→id lookup via `.maybeSingle()` (anti-enumeration: zero rows -> 403, not 500).
- `has_role_on_account` RPC under `auth.uid()` for membership check (BEFORE `generatePoTemplate()` invocation at line 89).
- All 4 spec headers (Content-Type / Content-Disposition / Content-Length / Cache-Control: no-store) present on success.
- Structured logging on every branch (warn/error/info) per ASVS L1 audit requirement.

The phase achieves its goal at the structural level. The remaining four human verification items cover visual fidelity (ARGB shades, banner appearance, formula auto-evaluation) and live-server behavior (auth redirect, cross-tenant 403, 500 catch path) that cannot be exercised programmatically. These are appropriate UAT/UI-testing concerns and align with the deferred-checkpoint pattern documented in both plan summaries.

Pre-existing test failures in `apps/web/app/home/[account]/charge-templates/` (typecheck) and `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/purchase-orders-and-containers.test.tsx` (`@kit/ui/sonner` import) are out of scope per verification instructions.

---

_Verified: 2026-04-22T22:45:00Z_
_Verifier: Claude (gsd-verifier)_
