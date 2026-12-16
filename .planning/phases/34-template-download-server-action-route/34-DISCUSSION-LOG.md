# Phase 34: Template Download Server Action + Route - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-22
**Phase:** 34-template-download-server-action-route
**Areas discussed:** XLSX library + styling, Instructions + Legend content, Auth scope for the GET route, Styling specifics + formula details

---

## XLSX library + styling

### Library choice

| Option | Description | Selected |
|--------|-------------|----------|
| Add exceljs (Recommended) | Battle-tested, full style support, async buffer output, ~500KB | ✓ |
| Add xlsx-js-style | Sheetjs fork that bolts on .s style support | |
| Keep xlsx, drop styling | Skip fills entirely; fails TPLT-02 SC#3 | |
| Stick with xlsx, raw XML hacks | Write style XML by hand; brittle | |

**User's choice:** Add exceljs (Recommended)
**Notes:** Existing sheetjs `xlsx@0.18.5` (community) cannot reliably apply fills/fonts. Required for TPLT-02 SC#3. Existing xlsx stays for unrelated paths (export, parser).

### Generator location

| Option | Description | Selected |
|--------|-------------|----------|
| po-upload-actions.ts | Co-located with parser/save action (matches spec layout) | |
| Dedicated po-template-generator.ts | Single-purpose file, cleaner boundary | ✓ |
| Inline in route.ts | Smallest surface, not reusable | |

**User's choice:** Dedicated po-template-generator.ts
**Notes:** Keeps generator independent from parser pipeline (Phases 37–39–41) so each can evolve without regression risk on the other.

### Blank data row count

| Option | Description | Selected |
|--------|-------------|----------|
| 20 rows | Spec baseline; small file | |
| 50 rows | Buffer for Property team typical batch | |
| 100 rows | Matches "up to 100 POs per upload" target | |
| Configurable constant | `BLANK_ROW_COUNT` constant defaulted to 20 | ✓ |

**User's choice:** Configurable constant (default 20)
**Notes:** Future tuning is a one-line change without redeploying the generator contract.

### Total formula emission strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Per-row indexed (Recommended) | One concrete A1 formula per row | ✓ |
| Single R1C1 formula | Library translates to A1 | |
| Shared formula range | Most space-efficient, some renderer quirks | |

**User's choice:** Per-row indexed (Recommended)
**Notes:** Renders identically in Excel and Numbers; no library-specific quirks.

---

## Instructions + Legend content

### Source for sheet content

| Option | Description | Selected |
|--------|-------------|----------|
| Export & commit the v1 XLSX now (Recommended) | Commit fixture, transcribe content, future visual diff possible | |
| Transcribe inline from the Linear attachment | User pastes verbatim text at execute time; no fixture committed | ✓ |
| Write fresh content matching the 14-column spec | Skip "verbatim"; risk of small drift | |
| Stub minimal, polish in a follow-up | 2-line Instructions + 3-row Legend now | |

**User's choice:** Transcribe inline from the Linear attachment
**Notes:** Generator code has the strings hardcoded after the user pastes content during execute pass. No fixture file committed.

### Instructions sheet topics

| Option | Description | Selected |
|--------|-------------|----------|
| How to fill each column | Required vs optional, date formats, numeric constraints | ✓ |
| Upload workflow overview | 3-step "download → fill → upload" recipe | ✓ |
| Blank rows behavior | Note that blank intermediate rows are silently skipped | |
| Error handling expectations | Per-row errors in preview, Confirm Upload blocked | ✓ |

**User's choice:** How to fill each column, Upload workflow overview, Error handling expectations
**Notes:** Blank-row skipping is intentionally excluded — not user-relevant at fill time (Phase 37 concern only).

### Legend sheet rows

| Option | Description | Selected |
|--------|-------------|----------|
| Color legend only (Recommended) | Yellow/Green/Grey explanation, 3 rows | ✓ |
| Color legend + section banner key | Plus PO HEADER vs LINE ITEM vs CALCULATED explanation | |
| Color legend + example row | Plus one filled example data row | |

**User's choice:** Color legend only (Recommended)
**Notes:** Section banner is self-explanatory on the main sheet; no example needed.

---

## Auth scope for the GET route

### Authorization level

| Option | Description | Selected |
|--------|-------------|----------|
| Team membership on the URL account (Recommended) | Verify accounts_memberships row matches [account] slug | ✓ |
| Just authenticated (`auth: true` only) | Any logged-in user can hit URL; template is generic | |
| Specific permission check | e.g. has_permission(user, account, 'shipments.view') | |
| Team membership OR super admin | Add super-admin bypass for support | |

**User's choice:** Team membership on the URL account (Recommended)
**Notes:** Blocks URL-sharing attacks (user A pasting their template URL into user B's browser against tenant A's slug).

### Cache-Control policy

| Option | Description | Selected |
|--------|-------------|----------|
| no-store (Recommended) | Never cache; reflects config changes immediately | ✓ |
| private, max-age=3600 | Browser-only cache for 1 hour | |
| No Cache-Control header | Let Next/Vercel defaults apply | |

**User's choice:** no-store (Recommended)
**Notes:** Prevents cached bytes from leaking across auth boundaries via corporate proxies; ensures config-driven changes are reflected immediately.

### Error response shape

| Option | Description | Selected |
|--------|-------------|----------|
| 500 JSON with logged context (Recommended) | NextResponse.json + getLogger() with account/user context | ✓ |
| 500 plain text | Simple Response('Failed', { status: 500 }), no logging | |
| Fallback to headers-only template | Optimistic; user gets unstyled template | |

**User's choice:** 500 JSON with logged context (Recommended)
**Notes:** Silent degradation is worse than visible failure — do not fall back to unstyled template.

---

## Styling specifics + formula details

### Fill hex color exactness

| Option | Description | Selected |
|--------|-------------|----------|
| Defer to v1 template hex values (Recommended) | User transcribes exact ARGB from Linear attachment | ✓ |
| Use semantic Tailwind-aligned hex | yellow-100 / green-100 / gray-200 equivalents | |
| Claude picks sensible defaults | Excel-standard light fills | |

**User's choice:** Defer to v1 template hex values (Recommended)
**Notes:** Zero visible drift from what Property team has already seen.

### Section banner row

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — merged cells across each scope (Recommended) | Row 1: PO HEADER (A:H), LINE ITEM (I:N), CALCULATED (O); headers on row 2 | ✓ |
| No section banner | Column headers only on row 1 | |
| Banner in Instructions sheet only | Keep main sheet clean | |

**User's choice:** Yes — merged cells across each scope (Recommended)
**Notes:** Merge ranges derive from Phase 33's `scope` field — `scope === 'po'` → A–H, `scope === 'line'` → I–N. No hardcoded letters.

### Cell number formats

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — date/number formats (Recommended) | dd/mm/yyyy / 0 / 0.00 for date / qty / unit_price | ✓ |
| Fills only, no number formats | Cells stay General | |
| Formats only on numeric columns | Skip date format, keep integer/decimal on qty/unit_price | |

**User's choice:** Yes — date/number formats (Recommended)
**Notes:** Reduces ambiguity for Property team. order_date as dd/mm/yyyy matches Lovisa's input convention (Phase 38 parser already accepts variants).

---

## Claude's Discretion

- Exact textual content of the Instructions and Legend sheets beyond the scope bullets in D-06/D-07 — user provides at execute time
- Pinning strategy for the new exceljs dependency (exact version vs caret range) — Claude selects a stable minor release at plan time
- Worksheet names ("Template" / "Instructions" / "Legend" vs alternatives matching v1 attachment)
- TypeScript return shape of generatePoTemplate() — Buffer vs ArrayBuffer vs Uint8Array
- Error message wording on 500 response
- Column widths on the main sheet
- Whether to freeze the header + banner rows

## Deferred Ideas

- Visual regression test comparing generated XLSX against a committed v1 fixture — XLSX diffing is noisy; revisit if drift becomes an issue post-UAT
- Admin dashboard "preview template" UI — super admin can impersonate or grab from any Lovisa test tenant
- Separate exceljs bundle for server-only code — already handled by `import 'server-only'` + Next.js auto-exclusion
- Localized template content — English-only for v1.10
- Caching generated bytes in memory / edge cache — D-09 says no-store for correctness; revisit only if volume becomes an issue
