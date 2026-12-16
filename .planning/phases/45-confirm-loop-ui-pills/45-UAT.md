---
status: complete
phase: 45-confirm-loop-ui-pills
source: [45-01-SUMMARY.md, 45-02-SUMMARY.md, 45-03-SUMMARY.md, 45-04-SUMMARY.md, 45-05-SUMMARY.md]
started: 2026-05-02T16:22:17Z
updated: 2026-05-03T00:00:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Confirm Upload Persists no_po and unmatched Rows
expected: Upload a CSV with one no-PO row and one unmatched-PO row. After confirming the import, both rows appear as new shipments in the Shipments list (createdCount reflects them).
result: pass
notes: "Originally an issue — blocker resolved by 45-04 (UI bucket fix), dark-mode contrast resolved by 45-05 (hardcoded no_po pill colors). Retest 2026-05-03: confirmed working."

### 2. Shipment List — "No PO" Grey Pill
expected: In the Shipments list PO column, a row created with no PO reference shows a grey "No PO" badge (instead of a PO number).
result: pass

### 3. Shipment List — "Unmatched" Amber Pill with raw_po_reference
expected: In the Shipments list PO column, a row uploaded with a PO reference that doesn't match any existing PO shows an amber "Unmatched" badge with the verbatim raw PO reference shown next to it (e.g. "Unmatched LOV-999").
result: pass

### 4. Shipment List — Matched Rows Render Unchanged
expected: For shipments whose PO matches an existing PO, the Shipments list PO column still shows the plain PO number — no pill, no badge, byte-identical to pre-v1.12 rendering.
result: pass

### 5. Shipment Detail Header — Pill in PO Number Row
expected: Open a shipment detail page for a no_po or unmatched row. The header card's "PO Number" row shows the appropriate pill (grey "No PO" or amber "Unmatched" with raw reference) in place of a bold PO number. Matched shipments still show the bold PO number.
result: passed
confirmed: "User visual UAT — pills render correctly on detail header for both no_po and unmatched rows."

### 6. Shipment Detail — Page Title Fallback
expected: For a shipment with no PO number (no_po or unmatched), the page title at the top of the detail page falls back to "Shipment {shipment_number}" instead of "PO {po_number}". For matched shipments, the title still reads "PO {po_number}".
result: passed
confirmed: "User visual UAT — title fallback verified on detail pages."
notes: "Breadcrumb UUID issue observed during T5/T6 navigation logged separately as TRZ-85 (pre-existing, out of scope for Phase 45)."

## Summary

total: 6
passed: 6
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps

- truth: "Uploading a CSV with no_po/unmatched rows produces a non-zero 'To Create' count and an enabled Confirm Import button, so the rows can be persisted via confirmTemplateImport."
  status: failed
  reason: "User reported: no_po and unmatched rows are parsed (2 rows, 0 errors) but 'To Create' shows 0 and Confirm Import button is disabled. The rows are not being counted in the create/summary bucket so the confirm action cannot fire. Root cause likely in how the new no_po/unmatched branch interacts with the row count for confirmTemplateImport."
  severity: blocker
  test: 1
  root_cause: "Phase 45's client-side upload preview component (apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx) was never updated to recognise the new 'no_po' and 'unmatched' row statuses introduced by Phase 44-03 (parser) and persisted by Phase 45-02 (server). The local ParsedRow.status union (line 50), ParseResult.summary shape (lines 65-70), importableCount filter (lines 459-461), and handleConfirmImport row filter (lines 238-240) all whitelist only 'update' and 'create'. For a pure no_po/unmatched batch this yields importableCount === 0, which feeds the disabled prop on the Confirm Import button (line 697). The 'To Create' StatCard binds to summary.createCount (correctly 0 for these rows — parser tracks them in noPoCount/unmatchedCount which the UI ignores). The server-side persistence branch (Phase 45-02) is correct and tested but unreachable from this UI. A `result as unknown as ParseResult` double-cast at line 182 suppressed the TypeScript drift signal."
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx"
      issue: "ParsedRow.status union (line 50), ParseResult.summary shape (lines 65-70), importableCount filter (lines 459-461), and handleConfirmImport row filter (lines 238-240) all exclude 'no_po' and 'unmatched'; Confirm Import disable gate at line 697; stale comment at line 184; double-cast at line 182 hides type drift."
    - path: "apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts"
      issue: "Reference only — already correct. ConfirmImportSchema (line 58) accepts no_po/unmatched; parser writes both statuses (lines 412, 680); summary counters at lines 125-126."
  missing:
    - "Widen ParsedRow.status union to include 'no_po' | 'unmatched' (line 50)."
    - "Extend ParseResult.summary with noPoCount and unmatchedCount (lines 65-70) to match the wire shape returned by the server."
    - "Update importableCount (lines 459-461) and handleConfirmImport row filter (lines 238-240) to count and forward no_po/unmatched rows, mapping each to a ConfirmImportSchema payload (status verbatim, shipmentId: r.shipmentId ?? null, purchaseOrderId: null, rawPoReference threaded through)."
    - "Add 'No PO' / 'Unmatched' StatCards and per-row table branches (lines 531-583) so users see what's being imported."
    - "Replace `result as unknown as ParseResult` double-cast at line 182 with the inferred parser return type so future wire-shape drift is a compile error."
    - "Update the stale comment at line 184 ('confirm imports all rows where status is update or create') to reflect the widened status set."
  debug_session: ".planning/debug/45-to-create-count-zero-for-no-po-unmatched.md"

- truth: "The 'No PO' grey pill renders with sufficient contrast in both light and dark mode."
  status: resolved
  resolved_by: "45-05 commit c2b1c08e — replaced no_po Badge with plain span using hardcoded bg-gray-200/text-gray-800 (light) and dark:bg-gray-600/dark:text-gray-100 (dark). User confirmed working in both themes across all three surfaces."
  reason: "Visual UAT (Test 1, post 45-04 fix): grey 'No PO' pill (Badge variant=\"secondary\") is barely readable in dark mode — text/background contrast too low. Light mode renders correctly. Must address before Phase 45 closes."
  severity: minor
  test: 1
  root_cause: "PoLinkStatusPill (apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx:23) uses Shadcn Badge variant='secondary' for the no_po case without a dark-mode override. The default secondary variant's bg/foreground pair lacks contrast on the dark theme's elevated card surfaces where this pill lands (shipment list table, detail header, upload preview row table). The amber 'unmatched' Badge variant='warning' is fine; only the grey/secondary no_po pill is affected."
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx"
      issue: "no_po branch (lines 21-30) uses variant='secondary' without dark-mode contrast tuning. Add a className that bumps text color (e.g. text-foreground or text-zinc-200) and/or background (bg-zinc-700/dark:bg-zinc-700) for dark mode, or switch to variant='outline' with an explicit border so the pill is legible on both themes."
  missing:
    - "Add dark-mode contrast classes to the no_po Badge in po-link-status-pill.tsx so 'No PO' text is legible against dark theme card surfaces. Verify visually in shipment list, shipment detail header, and upload preview row table."
    - "Sanity-check the same pill in upload-template-page.tsx Status column 'No PO' Badge (variant='outline') — apply the same dark-mode contrast pattern for consistency if needed."
