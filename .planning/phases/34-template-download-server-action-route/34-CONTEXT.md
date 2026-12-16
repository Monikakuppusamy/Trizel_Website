# Phase 34: Template Download Server Action + Route - Context

**Gathered:** 2026-04-22
**Status:** Ready for planning

<domain>
## Phase Boundary

An authenticated team member hits `GET /home/[account]/purchase-orders/download-template` and receives a freshly-generated, fully-styled `PO_Upload_Template_v1.xlsx` — 14 input columns + 1 calculated Total column + Instructions sheet + Legend sheet, built in memory from the Phase 33 `PO_TEMPLATE_COLUMNS` config. No static asset on disk.

Files introduced:
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts` (new — dedicated generator)
- `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` (new — Next.js route handler)

Out of scope for Phase 34:
- The "Download Template" button on the PO list page (Phase 35)
- Any parser / validator / grouper work (Phases 37–39)
- Any upsert / save action (Phase 41)
- Styling or content changes to the existing single-PO upload flow

</domain>

<decisions>
## Implementation Decisions

### XLSX library + generator organization
- **D-01:** Add `exceljs` as a new dependency to `apps/web`. Sheetjs `xlsx@0.18.5` community edition (already installed, used by 10+ files) cannot reliably apply cell fills, fonts, or merged-cell styling — required by TPLT-02 SC#3 (yellow/green/grey fills visually distinguishable). exceljs has battle-tested style support, native async buffer output, and fits the "one-off styled generator" use case. The existing `xlsx` dependency stays for the parser / export paths that don't need styling.
- **D-02:** `generatePoTemplate(): Promise<Buffer>` lives in a dedicated file `po-template-generator.ts` under `_lib/server/`. **Not** co-located with the parser/save action in `po-upload-actions.ts` — single-purpose boundary keeps the generator independent from the parser pipeline (Phases 37–39–41) so each can evolve without regression risk on the other.
- **D-03:** Export a `BLANK_ROW_COUNT` constant (default `20`) from the generator. Matches the spec baseline; future tuning is a one-line change without redeploying the generator contract.

### Total column formula
- **D-04:** Emit one concrete A1-addressed formula per pre-filled row — e.g. `=IF(L5="","",L5*M5)` through `=IF(L<5+BLANK_ROW_COUNT-1>="","",L<n>*M<n>)`. **Not** shared-formula ranges or R1C1 translation — per-row indexed formulas render identically in Excel and Numbers with no library-specific quirks. Loop index starts at row 3 (banner=1, headers=2, data=3..22 with default 20 rows).

### Instructions + Legend sheet content
- **D-05:** Content source: **transcribe inline from the Linear TRZ-13 attachment at execute time.** User provides the verbatim v1 Instructions text and Legend text during the plan/execute pass — generator code has the strings hardcoded after that paste. No separate fixture file is committed to the repo.
- **D-06:** Instructions sheet covers three topics, in order:
  1. How to fill each column (required vs optional, accepted date formats, numeric constraints for qty/unit_price) — can be driven off `PO_TEMPLATE_COLUMNS[].type` + `REQUIRED_KEYS` for accuracy.
  2. Upload workflow overview — the 3-step "download template → fill rows → upload" recipe that sets expectations for Phases 40–41's preview/confirm UX.
  3. Error handling expectations — per-row errors surface in the preview grid; Confirm Upload is blocked while any PO has errors.
  **Intentionally excluded:** blank-row skipping behavior (Phase 37) — not user-relevant at fill time.
- **D-07:** Legend sheet is minimal — three rows only:
  - Yellow fill → Required field
  - Green fill → Optional field
  - Grey fill → Calculated (do not edit)
  No section-banner key on the Legend sheet (the banner itself on the main sheet is self-explanatory); no example data row.

### Auth + response headers
- **D-08:** Route uses `enhanceRouteHandler({ auth: true })` from `@kit/next/routes` plus an explicit **team membership check**: verify the authenticated user has a row in `accounts_memberships` where the account's `slug` matches the `[account]` route param. Blocks URL-sharing attacks (user A pasting their template URL for user B to fetch against tenant A's slug). Pattern mirrors `apps/web/app/home/[account]/members/policies/route.ts`.
- **D-09:** Response `Cache-Control: no-store`. Template output is derived from `PO_TEMPLATE_COLUMNS` — if that config changes, the next download must reflect it. Also prevents cached bytes from leaking across auth boundaries via corporate proxies.
- **D-10:** On exceljs/buffer-build failure: return `NextResponse.json({ error: 'Failed to generate template' }, { status: 500 })` and log via `getLogger()` with `{ name: 'po-template-generator', accountSlug, userId, error }` context per CLAUDE.md logging guidance. Do **not** fall back to an unstyled template — silent degradation is worse than a visible failure.

### Fill colors + section banner + cell number formats
- **D-11:** Fill hex values (yellow/green/grey/navy) are deferred to **exact ARGB values transcribed from the v1 template** during execute time. Constants named `FILL_REQUIRED`, `FILL_OPTIONAL`, `FILL_CALCULATED`, `FILL_HEADER` (or similar) live at the top of `po-template-generator.ts`. Goal: zero visible drift from the Property team's reference file.
- **D-12:** Include a **section banner row** above the column header row on the main sheet:
  - Row 1 (merged A1:H1): "PO HEADER" — navy fill, white bold text
  - Row 1 (merged I1:N1): "LINE ITEM" — navy fill, white bold text
  - Row 1 (merged O1:O1): "CALCULATED" — grey fill, bold text
  - Row 2: column headers (from `PO_TEMPLATE_COLUMNS[].header` + `PO_TEMPLATE_CALCULATED_COLUMNS[0].header`)
  - Rows 3..(2+BLANK_ROW_COUNT): blank data rows with Total formula pre-filled
  Merged ranges derive from Phase 33's `scope` field — `scope === 'po'` → columns A–H, `scope === 'line'` → I–N. No hardcoded column letters; the generator computes ranges from the config.
- **D-13:** Apply Excel cell number formats beyond fills:
  - `order_date` (col C) → `dd/mm/yyyy` (matches Lovisa's input convention; Phase 38 parser already accepts this and variants)
  - `qty` (col L) → `0` (integer)
  - `unit_price` (col M) → `0.00` (2-decimal number)
  - Total (col O) → `0.00` (2-decimal, matching unit_price)
  Other columns stay `General`.

### Claude's Discretion
- Exact textual content of the Instructions and Legend sheets beyond the scope bullets in D-06/D-07 — user pastes the verbatim v1 content during execute.
- Pinning strategy for the new `exceljs` dependency (exact version vs caret range) — Claude selects a stable minor release at plan time.
- Worksheet names (e.g. "Template" / "Instructions" / "Legend" vs "PO Upload" / "How to Use" / "Color Key") — Claude picks sensible names matching the v1 attachment at execute time.
- TypeScript return shape of `generatePoTemplate()` — `Buffer` vs `ArrayBuffer` vs `Uint8Array`. Claude picks whatever matches the `NextResponse` constructor cleanly for the buffer body path.
- Error message wording on 500 response — user-neutral, actionable text.
- Width of each column on the main sheet — Claude derives from header-text length plus a reasonable padding.
- Whether to freeze the header + banner rows (`View > Freeze Panes`) — Claude decides; leans yes for Lovisa's typical 50+ row edits.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 2 (lines 170–206) — Phase 34 spec: file paths, GET handler signature, styling requirements, pass criteria.
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Template Column Mapping (lines 42–62) — the 15-column table (14 input + Total) with DB column mapping.
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Verification Matrix — test #10 (download template returns valid .xlsx).

### Roadmap + requirements
- `.planning/ROADMAP.md` §Phase 34 (lines 139–152) — 5 success criteria; requirements TPLT-02 + TPLT-03.
- `.planning/REQUIREMENTS.md` §TPLT-02 — downloaded file opens in Excel/Numbers; 14 input + Total; yellow/green/grey fills distinguishable.
- `.planning/REQUIREMENTS.md` §TPLT-03 — Instructions + Legend sheets present so a non-developer fills the template without external docs.

### Upstream (Phase 33 — consumed by this phase)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` — `PO_TEMPLATE_COLUMNS` (14-entry `as const` array), `PO_TEMPLATE_CALCULATED_COLUMNS` (Total column with formula placeholder), `PO_HEADER_KEYS` (8 keys scope==='po'), `LINE_ITEM_KEYS` (6 keys scope==='line'), `REQUIRED_KEYS` (11 required keys). **Do not duplicate any of this data; read from the config.**
- `.planning/phases/33-po-template-column-config/33-CONTEXT.md` — Phase 33 decisions including D-05 (Total is a sibling const, formula is a placeholder — Phase 34 finalizes row-indexed substitution — and D-07 (store_no remap happens at Phase 41 DB boundary, not here).

### Pattern to mirror
- `apps/web/app/home/[account]/members/policies/route.ts` — idiomatic `enhanceRouteHandler({ auth: true })` with account-slug parsing via Zod and context-aware responses. Mirror this for auth + param shape.
- `apps/web/app/api/token-usage/[accountId]/export/route.ts` — existing export route that streams an "xlsx" response with `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` + `Content-Disposition: attachment; filename=...`. Mirror the binary-response pattern (but note: this one actually ships CSV-with-xlsx-extension as a shortcut; Phase 34 must ship real XLSX bytes).
- `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts` + `upload-actions.ts` — sibling shipment template flow for structural inspiration (config + separate action), although shipments ships CSV not XLSX so styling details don't carry over.

### Schema + data context
- `apps/web/supabase/schemas/03-accounts.sql` — `public.accounts` (slug column used for membership check) and `accounts_memberships` table.
- `apps/web/supabase/schemas/05-memberships.sql` — `public.has_role_on_account(account_id)` helper the route can use for membership verification (preferred over raw `accounts_memberships` query).
- `apps/web/supabase/migrations/20260421090900_*.sql` — Phase 0 migration confirms `purchase_orders.store_number` (not `store_no`) and `po_type` enum (already reflected in Phase 33's D-07 comment).

### Library docs (consulted at plan time)
- `exceljs` docs — style/fill/formula/merged-cells API. New dependency for the repo.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`enhanceRouteHandler`** (`@kit/next/routes`): handles auth enforcement, Zod body parsing, and supplies `user` + `params` to the handler. Phase 34's route uses this.
- **`getSupabaseServerClient`** (`@kit/supabase/server-client`): Phase 34 uses this for the team-membership RLS-backed check on the `[account]` slug.
- **`public.has_role_on_account`** helper (from `accounts_memberships` schema): RLS-aware membership check via `.rpc(...)` — preferred over raw `accounts_memberships` SELECT because it runs under RLS and matches the codebase's established access-control idiom.
- **`getLogger`** (`@kit/shared/logger`): structured logging for the 500 error path (D-10).
- **`PO_TEMPLATE_COLUMNS` config** (Phase 33): single source of truth for column headers, required/optional classification (drives fill color), and scope (drives section-banner merge ranges).

### Established Patterns
- **`_lib/server/` naming + `import 'server-only'`**: every server-only module in the PO feature (e.g. `po-template-config.ts`, `po-parser.ts`, `po-queries.ts`) imports `'server-only'` at the top. Phase 34 generator follows the same convention; the route handler file does not (it's already implicitly server-only via the App Router `route.ts` convention).
- **Binary `NextResponse` with `Content-Disposition: attachment`**: existing `app/api/token-usage/[accountId]/export/route.ts` does this (though with CSV-as-xlsx cheating). Phase 34 does it properly with real XLSX bytes.
- **`Tables<'...'>` / RLS reliance**: Phase 34's auth check runs under the user's session, so RLS takes care of "can this user see this account" as a safety net. D-08's explicit membership check is belt-and-suspenders.

### Integration Points
- **Upstream dependency:** Phase 33's `po-template-config.ts` — every generator decision reads from this file's exports. No column letters, no header strings, no required/optional metadata is hardcoded in Phase 34.
- **Downstream consumer:** Phase 35's "Download Template" button — reads the route URL, renders `<a href="..." download>`. Phase 34 must emit real XLSX bytes (not CSV-with-xlsx-extension) because Phase 35's anchor-based download bypasses any client-side MIME fixup.
- **Parallel work:** Phase 36 (upload page) is independent and can land in parallel; no shared code with Phase 34 beyond the future Phase 40 wiring.

</code_context>

<specifics>
## Specific Ideas

- **No new dependency besides `exceljs`** — do not add fallback libraries, shims, or polyfills. Single dep, single purpose.
- **Column letters are derived, not hardcoded** — the section banner merge ranges (A1:H1 for PO HEADER, I1:N1 for LINE ITEM, O1 for CALCULATED) are computed from `PO_HEADER_KEYS.length` and `LINE_ITEM_KEYS.length` in Phase 33's config, not written as literal `'A1:H1'` strings. Same for the Total formula column index (derived from the position of Total relative to `L` qty and `M` unit_price).
- **Verbatim "No POs found" UX is NOT this phase's concern** — Phase 40 handles the zero-data-rows case on upload; Phase 34 just emits the template with blank rows. The generated template itself always has `BLANK_ROW_COUNT` empty rows regardless of anything.
- **Mirror v1 template visual appearance exactly** — Lovisa's Property team has already seen the v1 template; any visible drift (wrong yellow shade, different merged ranges, missing Instructions section) risks confusion at UAT. Treat the v1 Linear attachment as the visual spec, not the spec doc.
- **`generatePoTemplate()` must be pure** — no DB calls, no env reads, no side effects. Takes zero arguments (or at most a `{ blankRowCount }` override for future-proofing), returns `Promise<Buffer>`. Auth and logging live in the route handler, not the generator.

</specifics>

<deferred>
## Deferred Ideas

- **Visual regression test comparing generated XLSX against a committed v1 fixture** — considered as a safety net for TPLT-02 SC#3 ("visually distinguishable without a legend"). Deferred: XLSX diffing is noisy (timestamps, zip ordering, XML namespace quirks) and would need a dedicated tool. Revisit if the template visually drifts post-UAT.
- **Admin dashboard "preview template" UI** — considered so support can see what Property team downloads without needing a real Lovisa account. Deferred: super admin can impersonate or just grab the file from any Lovisa test tenant. Revisit if a non-tenant internal preview is actually needed.
- **Separate exceljs bundle for server-only code** — considered to keep exceljs out of any client bundle. Deferred: the generator lives in `_lib/server/` with `import 'server-only'`, and Next.js excludes server-only modules from client bundles automatically. No action needed.
- **`po_type` column in the template** — explicitly excluded from this milestone per the source spec §Context; the column default `'local_pick'` is set at Phase 41 INSERT time, and UPDATE preserves the existing value. Not Phase 34's concern.
- **Localized template content** — considered for multi-lingual future customers. Deferred: English-only for v1.10, matches the shipments template convention. No i18n keys in Phase 34 content.
- **Caching generated bytes in memory / edge cache** — considered for high-traffic download scenarios. Deferred: download volume is low (Property team downloads ~once per upload session), D-09 says `no-store` for correctness. Revisit only if volume becomes an issue.

</deferred>

---

*Phase: 34-template-download-server-action-route*
*Context gathered: 2026-04-22*
