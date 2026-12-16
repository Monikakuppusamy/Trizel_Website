# Phase 36: Upload Page Route + Empty Dropzone - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-23
**Phase:** 36-upload-page-route-empty-dropzone
**Areas discussed:** Permission + entry point, Dropzone layout & design, File validation strictness, 3-state scaffold + accept behavior

---

## Permission + Entry Point

| Option | Description | Selected |
|--------|-------------|----------|
| Team-membership only | Anyone in the account can load `/upload`; confirm-upload fails later for read-only users | |
| `purchase_orders.manage` gate | Server-component check via `has_permission` RPC; unauthorized → redirect silently | ✓ |
| `notFound()` / `forbidden()` on unauthorized | Hard deny with a 404/403 page | |

| Option | Description | Selected |
|--------|-------------|----------|
| Add a new "Bulk Upload" button to PO list toolbar | Second button next to "Upload PO", linking to `/upload` | |
| Replace existing "Upload PO" button with a link to `/upload` | Single-PO dialog goes away | |
| Dropdown menu on "Upload PO" with two options | "Single PO" (existing dialog) + "Multiple POs" (new route) | |
| Defer entry-point decision, URL-only access this phase | No change to `po-list-client.tsx`; single-PO dialog stays production path | ✓ |

**User's choice:** Gate `/upload` by `purchase_orders.manage` — it's a write action, matches the existing dialog's gate. Defer the entry point; do not touch `po-list-client.tsx`. Existing single-PO dialog stays as Lovisa's production path. URL-only access for Phase 36 is fine.
**Notes:** Rationale accepted without pushback. Unauthorized response style (silent `redirect` to PO list vs hard `notFound()`) falls under Claude's discretion — recorded in D-02 as silent redirect.

---

## Dropzone Layout & Design

| Option | Description | Selected |
|--------|-------------|----------|
| Full-page centered empty state (spec ASCII) | Bare dashed-border box, title above, helper below; mirrors `GSD_TRZ13_MultiPO_Upload.md` §Phase 4 sketch | ✓ |
| Shipments-style card-contained layout | `<Card>` shell with CardHeader + CardContent; room for future Instructions panel | |
| Hybrid (Card wrapper with full-page centered dropzone inside) | Middle ground for visual consistency with shipments upload | |

| Option | Description | Selected |
|--------|-------------|----------|
| Include inline "Download Template" shortcut on `/upload` | Helps users who land on `/upload` without first downloading the template | |
| Omit the shortcut | Phase 35 already placed it prominently on the PO list page | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Add column-reference / Instructions panel next to dropzone | Would mirror `shipments/upload/page.tsx` which renders a column table under the dropzone | |
| No Instructions panel | Phase 34 template already carries Instructions + Legend sheets inside the `.xlsx` | ✓ |

**User's choice:** Full-page centered empty state per spec ASCII. No inline Download Template on `/upload` (duplicate of Phase 35). No card container with Instructions panel (YAGNI).
**Notes:** Final Tailwind classes and optional `<Card>` wrapper left to Claude's discretion at execute time — the core layout decision is the spec ASCII sketch as the visual spec.

---

## File Validation Strictness

| Option | Description | Selected |
|--------|-------------|----------|
| Extension only (`.xlsx`) | Simplest; relies on filename | |
| Extension + MIME type | Tolerates mislabeled MIME on some browsers | |
| Extension + MIME + 10MB max size (mirror `po-upload-dialog.tsx`) | Full safety net, consistent with existing single-PO dialog | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Accept `.xlsx` AND `.xls` (match `po-upload-dialog.tsx`) | Matches existing single-PO dialog | |
| Tighten to `.xlsx` ONLY (drop `.xls`) | Matches multi-PO parser (exceljs can't reliably read legacy `.xls` BIFF format) | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Neutral toast: "Only .xlsx files accepted" | Short, factual | |
| Guided toast with link to template: "Please upload a .xlsx file using the PO Upload Template" | Actionable — user can get the template from the toast | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Take first file silently on multi-file drop | Matches `po-upload-dialog.tsx:88` (`e.dataTransfer.files[0]`) | |
| Reject multi-file drop with explicit toast | "Please upload one PO file at a time" — avoids masking user intent | ✓ |

**User's choice:** Extension + MIME + 10MB max (mirror `po-upload-dialog.tsx` exactly). Tighten to `.xlsx` only (drop `.xls`). Guided toast wording with link to Phase 34 download route. Reject multi-file drops with explicit toast.
**Notes:** Sonner `action` prop vs inline `<a>` in the toast body is Claude's discretion at execute time (D-09). `.xls` dropped because multi-PO parser uses exceljs which reads OOXML `.xlsx` specifically — accepting `.xls` would silently fail downstream in Phase 37.

---

## 3-State Scaffold + Accept Behavior

| Option | Description | Selected |
|--------|-------------|----------|
| Type declaration only, no `useState` | `type FlowState = 'empty' \| 'preview' \| 'confirmed'` but component always renders empty | |
| `useState<FlowState>('empty')` + only empty branch rendered | Preview/confirmed are dead state values | |
| `useState<FlowState>('empty')` + all 3 branches stubbed with placeholder JSX | Phase 40 replaces preview branch without restructuring | ✓ |
| Separate components per state composed by parent | `<EmptyState/>`, `<PreviewState/>`, `<ConfirmedState/>` with a thin container | |

| Option | Description | Selected |
|--------|-------------|----------|
| `console.log(file.name)` only per spec | Literal spec implementation; no premature positive feedback | ✓ |
| `console.log` + toast ack ("File received, preview coming soon") | Friendlier UAT signal that the drop was registered | |
| Store file in state + show "1 file ready" indicator | Dry-run for Phase 40 | |

**User's choice:** Literal `useState<'empty'|'preview'|'confirmed'>` with all 3 branches stubbed (preview/confirmed return placeholder JSX or null). Phase 40 fills branches, doesn't restructure. On valid drop: `console.log(file.name)` only. No toast ack — would be premature positive feedback for an unprocessed file.
**Notes:** Hand-off contract with Phase 40 recorded in D-13: Phase 40 adds `parsedPos` state + `handleCancel`, replaces `PreviewPlaceholderJSX`. Phase 36 does NOT introduce parser-coupled state now — avoids dead code Phase 40 has to reconcile.

---

## Claude's Discretion

- Exact Tailwind class names on the dropzone wrapper (match spec ASCII framing).
- Whether to wrap dropzone in `<Card>` or bare `<div>`.
- Icon choice (`FileUp` vs `FileSpreadsheet` vs `Upload`).
- Drag-over class names and transition timing.
- Placeholder content for preview/confirmed branches (null vs minimal `<div>` vs `<Card>TODO</Card>`).
- Browse affordance: separate visible `<Button>` below dropzone vs clickable-dropzone-only.
- Final helper text wording ("Accepts .xlsx files using the PO Upload Template" verbatim, or mild tightening).
- Sonner `action` prop vs inline `<a>` in the toast body (depends on `@kit/ui/sonner` wrapper capabilities at execute time).
- Unauthorized-access response: silent `redirect('/home/${accountSlug}/purchase-orders')` chosen per D-02.

## Deferred Ideas

- Entry point from PO list page to `/upload` — re-scope during or after Phase 40.
- Instructions / column-reference panel on upload page — revisit if UAT reveals confusion.
- Realtime progress indicator during `parsePoUpload()` — Phase 40 concern.
- Analytics event on valid-file-drop — batch with Phase 35's deferred template-download analytics.
- Support for `.xls` legacy files — revisit only if customer demands.
- Multi-file batch upload — mental model is "one .xlsx = N POs"; revisit if batch-of-files becomes a need.
- Toast with inline `<a>` fallback if sonner `action` prop is unsupported — Claude's discretion at execute time.
