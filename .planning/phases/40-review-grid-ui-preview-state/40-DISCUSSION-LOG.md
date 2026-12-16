# Phase 40: Review Grid UI (Preview State) - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-25
**Phase:** 40-review-grid-ui-preview-state
**Areas discussed:** Error display pattern, Summary header style, Confirm + Cancel UX, Loading + 'No POs found'

---

## Error display pattern

### Q1: How should per-row errors render under each affected PO row?

| Option | Description | Selected |
|--------|-------------|----------|
| Always-visible expanded | Errors render as sub-rows directly below the PO row, always visible. No click needed. Matches the spec ASCII sketch literally. | |
| Click to expand (collapsed default) | PO row shows '⚠ 2 errors' with a chevron; click expands. Default collapsed. Keeps the table compact but adds friction in a state visited specifically because errors exist. | |
| Auto-expand errored, collapse ready | POs with errors render expanded by default; ready POs render as a single compact row. Matches actionable surface to visual surface. | ✓ |

**User's choice:** Auto-expand errored, collapse ready
**Notes:** D-01. Best of both — visual weight matches the actionable surface. Single branching `<>` fragment in the row renderer.

### Q2: When a PO has both errors AND warnings on the same row, how should they render?

| Option | Description | Selected |
|--------|-------------|----------|
| Errors first, warnings below | Auto-expanded errored PO shows red error sub-rows first, then amber warning sub-rows. Two distinct severity groups. | ✓ |
| Mixed by row number | Sub-rows render in rowNumber order regardless of severity. Each row keeps its color. | |
| Errors only when both present, warnings hidden | Suppress warnings on errored POs. Conflicts with Phase 39 D-09. | |

**User's choice:** Errors first, warnings below
**Notes:** D-02. Severity-first framing — fix errors first, then optionally warnings.

### Q3: What does the 'Status' cell render for a Ready PO with warnings (no errors)?

| Option | Description | Selected |
|--------|-------------|----------|
| Mixed badge: '⚠ N warnings (Ready)' | Single amber badge with count; PO still counts as ready for Confirm gate. Auto-expand applies — warnings render as sub-rows. | ✓ |
| Green '✓ Ready' only — warnings invisible until expanded | Status cell stays clean; warnings appear only on manual expand. Cleaner happy-path but hides paid-for signal. | |
| Green '✓ Ready' + tiny warning dot | Status reads '✓ Ready' with small amber dot; auto-expand still applies. Compromise between the two extremes. | |

**User's choice:** Mixed badge: '⚠ N warnings (Ready)'
**Notes:** D-03. Surfaces signal at-a-glance. The `(Ready)` parenthetical disambiguates from blocked POs.

---

## Summary header style

### Q1: How should the preview-state summary header render?

| Option | Description | Selected |
|--------|-------------|----------|
| Stat-card row (4 cards) | Mirrors shipments/upload-template-page.tsx:436-460 pattern: 4 stats in a Card. Heavy visual but proven. | ✓ |
| Single inline banner | One sentence: 'Preview — 3 POs found, 15 line items · 2 Ready, 1 With errors'. Compact, matches spec ASCII. | |
| Heading line + stat strip | Bold 'Preview' + flex strip with colored stats. Lighter than cards. | |

**User's choice:** Stat-card row (4 cards)
**Notes:** D-04. Cards: POs found / Line items / Ready / With errors. Orphan bucket counts toward "With errors" but not toward "POs found".

### Q2: Where should the file name + Cancel button sit relative to the summary?

| Option | Description | Selected |
|--------|-------------|----------|
| File name + ghost Cancel above summary | Top row mirrors shipments/upload-template-page.tsx:423-434. User can bail before reading summary. | ✓ |
| File name only on top, single Cancel in action bar | Tighter, fewer escape paths. | |
| No file name, just summary | Skip metadata entirely. Loses the "previewing X file" affordance. | |

**User's choice:** File name + ghost Cancel above summary
**Notes:** D-05. Two-Cancel duplicate is intentional and matches shipments — top is "bail out before reading", bottom is "I read, no thanks".

---

## Confirm + Cancel UX

### Q1: How should the Confirm Upload button telegraph state when one or more POs have errors?

| Option | Description | Selected |
|--------|-------------|----------|
| Disabled + dynamic count label | Button text reflects state: 'Confirm Upload (2 POs)' / 'Confirm Upload — fix 1 PO'. | |
| Disabled + summary text below | Button stays 'Confirm Upload'; below it (when disabled) helper text 'Fix errors in 1 PO before confirming.' | ✓ |
| Disabled + tooltip on hover/focus | Cleanest visual; least discoverable on touch / for screen-readers. | |
| Disabled + count both above + label changes | Combined approach. | |

**User's choice:** Disabled + summary text below
**Notes:** D-06. Button label stays clean. Helper text only appears when disabled.

### Q2: What does Cancel do when clicked from preview state?

| Option | Description | Selected |
|--------|-------------|----------|
| Immediate reset, no confirmation | Cancel resets state machine, clears parsedPos and currentFile. No modal. Per Phase 36 D-13 hand-off. | ✓ |
| Confirm if errors visible (lightweight modal) | Modal if parsedPos has errors; immediate reset if clean. | |
| Confirm always | Always show modal. Safest but most friction. | |

**User's choice:** Immediate reset, no confirmation
**Notes:** D-07. Nothing has been persisted — Cancel is non-destructive.

### Q3: How should the __no_po__ bucket affect Confirm Upload?

| Option | Description | Selected |
|--------|-------------|----------|
| Block confirm — surfaces alongside other errored POs | Counts as 1 errored PO. No special-case branch in the gate. | ✓ |
| Block confirm + special label in helper text | 'Fix errors in 1 PO and 3 unassigned rows…' | |
| Allow confirm, skip orphan rows silently | Conflicts with UPLD-03 'no silent skipping'. | |

**User's choice:** Block confirm — surfaces alongside other errored POs
**Notes:** D-08. Phase 39's design intentionally makes the orphan a normal `ParsedPo` — no special-case branch needed.

### Q4: Where should the Cancel + Confirm Upload buttons live in the layout?

| Option | Description | Selected |
|--------|-------------|----------|
| Bottom action bar, right-aligned | Mirrors shipments/upload-template-page.tsx:582-601 verbatim. | ✓ |
| Bottom + sticky on scroll | Adds CSS complexity for typical small upload sizes. | |
| Top, right of summary | Violates "review before commit" framing. | |

**User's choice:** Bottom action bar, right-aligned
**Notes:** D-09. Standard pattern.

---

## Loading + 'No POs found'

### Q1: What renders while parsePoUpload is running?

| Option | Description | Selected |
|--------|-------------|----------|
| Locked dropzone + inline spinner | Dropzone stays visible but disabled; spinner replaces icon area. Same surface, just busy. | ✓ |
| Skeleton table immediately | Transition to 'preview' immediately, render skeleton rows. May flicker on sub-second parses. | |
| Toast 'Parsing…' + disabled dropzone | Loading toast detached from action surface. | |

**User's choice:** Locked dropzone + inline spinner
**Notes:** D-10. NO new flowState literal — composed boolean (`isParsing`) on the empty branch.

### Q2: How should the zero-data-rows case render?

| Option | Description | Selected |
|--------|-------------|----------|
| Preview state, full-width empty card replaces table | Full preview chrome (file name + Cancel + stats showing 0); empty Card replaces the table. Confirm hidden. | ✓ |
| Banner above empty table | Stat row + Alert banner above empty-tbody table. More chrome, same info. | |
| Auto-revert to empty state + toast | Conflicts with ROADMAP SC #6. | |

**User's choice:** Preview state, full-width empty card replaces table
**Notes:** D-11. Honors ROADMAP SC #6. Confirm hidden entirely (not disabled — nothing to confirm).

### Q3: What happens if parsePoUpload throws?

| Option | Description | Selected |
|--------|-------------|----------|
| Stay in dropzone + destructive toast | Catch in 'use server' wrapper, return discriminated-union error code; client toasts. Same shape as wrong-file-type rejection. | ✓ |
| Transition to preview with error banner | Creates ambiguity at the rendering layer. | |
| Toast + auto-revert to empty after 2s | No clear value over option 1. | |

**User's choice:** Stay in dropzone + destructive toast
**Notes:** D-12. Phase 39 D-19 mapping: 'invalid_xlsx' → "This file isn't a valid .xlsx"; 'empty_workbook' → "The file appears empty or corrupted".

### Q4: Should the parser-failure toast offer a 'Download Template' action button?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — same Download Template action | Mirrors Phase 36 D-09 wrong-file-type toast. Recovery path. | ✓ |
| No — plain destructive toast only | Simpler. User must find the button on the PO list page. | |

**User's choice:** Yes — same Download Template action
**Notes:** D-13. Most common cause of an invalid-xlsx error is the user breaking the template — Download Template is the recovery path.

---

## Claude's Discretion

Server-action wrapper file location (recommended: new `_lib/server/po-upload-page-actions.ts`); discriminated-union return shape `{ success: true; pos } | { success: false; error: 'invalid_xlsx' | 'empty_workbook' }`; sentinel rendering label `'Unassigned rows'`; table column order `[PO Number] [Store] [Line Items] [Status]`; Tailwind class details on stat cards / sub-rows / empty card; data-test attribute names for new preview surfaces; useMemo on derived stats (skip — typical upload is small); i18n posture (continue Phase 36 D-17 hardcoded); accessibility (aria-expanded on auto-expanded rows, aria-describedby on disabled Confirm).

## Deferred Ideas

Inline 'Edit before save' editing in the preview grid; click-to-collapse on auto-expanded POs; sticky bottom action bar; memoizing derived stats; aria-live region on parse completion; single-line banner alternative to stat cards; orphan-aware microcopy for helper text; toast-on-parse-success; virtualization for >100 POs; react-hook-form for confirm gating; server-action retry on empty workbook; telemetry on parse-failure rate.
