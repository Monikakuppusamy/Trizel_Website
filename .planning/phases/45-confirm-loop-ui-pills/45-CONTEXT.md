# Phase 45: Confirm Loop + UI Pills — Context

**Gathered:** 2026-05-02
**Status:** Ready for planning

<domain>
## Phase Boundary

Two coupled deliverables:

1. **Confirm-loop persistence path** — extend `confirmTemplateImport` in `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` so rows with `status = 'no_po' | 'unmatched'` (currently `continue`d past per Phase 44 D-19) are persisted to `public.shipments` with `po_number = NULL`, `po_link_status = <row.status>`, and `raw_po_reference = <verbatim CSV value | null>`. Path covers both insert (no shipmentId) and update (Phase 44 D-06/D-07 dedup hit on shipment_number).

2. **UI pills** — render a grey `No PO` and amber `Unmatched` pill on Shipment List (PO column) and Shipment Detail (header card "PO Number" field), with `raw_po_reference` displayed inline alongside the amber pill. Matched rows continue to render `po_number` as plain text (no regression).

In scope: `upload-actions.ts` confirm-loop branch for `'no_po'`/`'unmatched'`; new `_components/po-link-status-pill.tsx`; modifications to `shipment-table.tsx`, `shipment-detail-header.tsx`, and `[shipmentId]/page.tsx`; extend `shipment-queries.ts` list-projection select string + `ShipmentListItem` interface; Vitest coverage of new confirm-loop branches.

Out of scope (other phases): Phase 46 — dedicated Unmatched POs route + manual-mapping UX. Phase 47 — Path A auto-link extension when a matching PO is later created. Hierarchy/LSP/MBL/Export surfaces are NOT updated to project `po_link_status` / `raw_po_reference` in this phase (no pill rendering on those surfaces yet — follow-up).

</domain>

<spec_lock>
## Locked by ROADMAP success criteria (do NOT re-discuss)

- After confirming a blank-PO row → DB has `po_link_status = 'no_po'`, `po_number IS NULL`; grey `No PO` pill in PO column on Shipment List.
- After confirming `PO Number = 'LOV-999'` (not in system) → `po_link_status = 'unmatched'`, `po_number IS NULL`, `raw_po_reference = 'LOV-999'`; amber `Unmatched` pill in PO column on Shipment List.
- Pills also render on Shipment Detail page (POOPT-PILL-02, POOPT-PILL-04).
- `raw_po_reference` displayed visibly alongside the amber `Unmatched` pill on both List and Detail — no hover, no navigation (POOPT-PILL-05).
- Matched rows (`po_link_status = 'matched'`) render `po_number` as plain text — no regression vs pre-v1.12.

</spec_lock>

<decisions>
## Implementation Decisions

### Pill component

- **D-01:** New wrapper component `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx`. Props: `{ status: Database['public']['Enums']['shipment_po_link_status']; rawPoReference?: string | null }`. Internally maps status → @kit/ui `Badge` variant + label. Returns `null` for `status = 'matched'` (caller renders `po_number` plain text). Renders the amber pill + raw reference together when status is `'unmatched'` and `rawPoReference` is non-empty (single span: `<Badge variant='warning'>Unmatched</Badge> <span className='ml-2 font-mono text-xs text-muted-foreground'>{rawPoReference}</span>`). Renders the grey pill alone for `'no_po'` (`<Badge variant='secondary'>No PO</Badge>` — `secondary` is the closest existing variant to spec "grey"; do NOT extend `packages/ui/src/shadcn/badge.tsx` with a new variant in this phase).
- **D-02:** Pill labels are hard-coded English: `Unmatched`, `No PO`. No i18n in this phase — matches the existing un-translated Shipment List column headers and Phase 44 notification body. Researcher: confirm no `purchase-orders` or `teams` namespace key already exists; if one does, use `Trans` instead.
- **D-03:** Caller pattern in PO column / detail header:
  ```tsx
  {shipment.po_link_status === 'matched'
    ? <span className="font-medium">{shipment.po_number}</span>
    : <PoLinkStatusPill status={shipment.po_link_status} rawPoReference={shipment.raw_po_reference} />}
  ```
  This keeps the matched-path render byte-identical to today (success criterion #5).

### Confirm-loop persistence

- **D-04:** Add a new branch in `confirmTemplateImport` (`upload-actions.ts:765+`) BEFORE the existing `'create'` and `'update'` branches:
  ```ts
  if (row.status === 'no_po' || row.status === 'unmatched') {
    // INSERT or UPDATE inline — see D-05/D-06
    continue;
  }
  ```
  Replaces the current Phase 44 placeholder `continue` (lines ~826–836). The `'matched'`/`'create'`/`'update'` branches below stay byte-identical — they continue to call the existing `createShipment` helper unmodified.
- **D-05 (Insert path):** When `row.shipmentId` is null/undefined: `client.from('shipments').insert({ account_id: accountId, po_number: null, po_link_status: row.status, raw_po_reference: row.rawPoReference ?? null, order_placement_date: row.orderPlacementDate ?? todayIso, status: 'created', phase: 'origin', is_at_risk: false, created_by: user.id, updated_by: user.id, ...milestoneFieldsFromRowCreateFields }).select('id').single()`. Does NOT call `createShipment` helper (it requires non-null `poNumber` and runs a duplicate-PO check that is irrelevant here). Does NOT call `recalculateShipmentRisk` because the unmatched/no_po path may have no milestone dates and risk recalculation can be triggered later when the row is mapped to a real PO (Phase 46) or when milestones are added. After insert: `totalCreatedCount++`, push `data.id` into `updatedShipmentIds` (mirrors existing 'create' branch accounting).
- **D-06 (Update path):** When `row.shipmentId` is set (Phase 44 D-06/D-07 dedup matched on `shipment_number`): `client.from('shipments').update({ po_number: null, po_link_status: row.status, raw_po_reference: row.rawPoReference ?? null, updated_by: user.id, ...milestoneFieldsFromRowUpdateFields }).eq('id', row.shipmentId).eq('account_id', accountId)`. Explicitly OVERWRITES `po_number` to NULL even if the existing row had a non-null `po_number` — this is correct because the operator is uploading a CSV where that shipment_number now has a blank/unmatched PO; the new state is the source of truth. After update: `totalUpdatedCount++`, push `row.shipmentId` into `updatedShipmentIds`.
- **D-07:** Matched / 'create' / 'update' rows do NOT explicitly set `po_link_status` — rely on Phase 43 schema default (`DEFAULT 'matched'` per `43-02-migration-SUMMARY.md` line 80). Smaller diff and success criterion #5 (matched rows look like pre-v1.12) is trivially satisfied.
- **D-08:** Audit-log behavior: the no_po/unmatched insert/update path does NOT need to write `shipment_audit_log` rows differently than the existing branches. If the `'create'`/`'update'` branches today rely on a DB trigger to write the audit row, the new branch inherits that for free. If they call audit-log code explicitly in app land, the new branch should match that behavior. Researcher to confirm during planning.
- **D-09 (Notification wire-up):** No change. Phase 44 already counts `noPoCount + unmatchedCount` from parser output and Phase 44-05 wired `notifyUploadOutcome` into `confirmTemplateImport`. Phase 45 only adds persistence — the notifier branch stays identical.

### List rendering

- **D-10:** `shipment-table.tsx:122` — replace the cell body with the D-03 pattern. The cell wrapper stays `<TableCell className="font-medium">…</TableCell>`. Pill + raw reference render on a single line in muted mono (matches Phase 44 D-13 voice — operator sees the verbatim forwarder value without navigating).
- **D-11:** Empty-state and column header unchanged. The "PO" column header label stays "PO" (or whatever today's i18n key resolves to). No tooltip on the pill — visibility is achieved by the inline raw_po_reference render.

### Detail rendering

- **D-12:** Page title (`apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx:84`) — change from `title={\`PO ${shipment.po_number}\`}` to a fallback expression: when `shipment.po_link_status === 'matched'` (or `po_number` is non-null) → `PO ${shipment.po_number}` (unchanged); otherwise → `Shipment ${shipment.shipment_number ?? '(no reference)'}`. Mirrors the breadcrumb pattern at line 117 (`shipment.shipment_number || shipment.po_number`).
- **D-13:** Header card (`shipment-detail-header.tsx:58`) — replace the line `<p className="text-2xl font-bold text-foreground">{shipment.po_number}</p>` with the D-03 pattern. For non-matched rows, the value cell renders the `<PoLinkStatusPill />`; the "PO Number" label above it stays the same (do NOT relabel to "PO Reference"). The pill sits where the bold po_number was; raw_po_reference renders inline next to the amber pill in mono.
- **D-14:** ShipmentDetail type (`shipment-detail-queries.ts:91` already does `select('*')`) — `Tables<'shipments'>` already includes `po_link_status` and `raw_po_reference` after Phase 43 typegen, so the detail path needs no projection change. Header component prop type widening only.

### Projection & types

- **D-15:** Extend the list-query projection in `shipment-queries.ts:182` from `'id, po_number, shipment_number, container_number, destination_location, phase, eta, etd, target_delivery_date, is_at_risk, risk_reason, status, order_placement_date, master_bill_id'` to additionally include `po_link_status, raw_po_reference`. Order at the end so the diff is minimal.
- **D-16:** Widen the `ShipmentListItem` interface at `shipment-queries.ts:13`:
  - Change `po_number: string | null` (already nullable per Phase 43).
  - Add `po_link_status: Database['public']['Enums']['shipment_po_link_status'];`
  - Add `raw_po_reference: string | null;`
  - Update the `.map()` shapers at lines 239 and 269 to thread the two new fields through.
- **D-17:** No projection updates to `hierarchy-queries.ts`, `lsp-entity-queries.ts`, `export-actions.ts`, `mbl-queries.ts`, or `container-queries.ts` in this phase. Pills are not rendered on those surfaces in v1.12. Follow-up phases or a v1.13 sweep can extend coverage.

### Test coverage

- **D-18:** New Vitest tests in `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts` (sibling to the existing file from Phase 44):
  - Test: confirmTemplateImport inserts a `no_po` row → asserts `client.from('shipments').insert` called with `{ po_number: null, po_link_status: 'no_po', raw_po_reference: null }` and `totalCreatedCount === 1`.
  - Test: confirmTemplateImport inserts an `unmatched` row → asserts insert called with `{ po_number: null, po_link_status: 'unmatched', raw_po_reference: 'LOV-999' }`.
  - Test: confirmTemplateImport updates a no_po row when `row.shipmentId` is set → asserts `client.from('shipments').update` called with `{ po_number: null, po_link_status: 'no_po', raw_po_reference: null }` and `.eq('id', shipmentId)`, plus `totalUpdatedCount === 1`.
  - Test: confirmTemplateImport updates an unmatched row when `row.shipmentId` is set → asserts update called with `{ po_link_status: 'unmatched', raw_po_reference: 'LOV-999' }`.
  - Regression test: matched/create row inserts WITHOUT explicitly setting `po_link_status` (D-07) — asserts the existing createShipment call signature is unchanged.
- **D-19:** New component test for `po-link-status-pill.tsx` (Vitest + React Testing Library): renders Badge with `variant='warning'` for status='unmatched', rawPoReference visible; renders `variant='secondary'` for 'no_po'; returns null for 'matched'.
- **D-20:** No e2e Playwright in this phase. Phase 36-02 e2e tests are deferred post-go-live (per STATE.md deferred items). Visual verification of pills happens in HUMAN-UAT.

### Migration / deploy

- **D-21:** Zero schema changes. No migration, no `db push`, no typegen. Phase 43 already shipped `po_link_status` enum + column, `raw_po_reference` text column, and nullable `po_number`; Phase 44 shipped parser status union extensions and the typegen ran in 43-04. Verify via `grep "po_link_status\|raw_po_reference" apps/web/lib/database.types.ts` returning hits — already confirmed during context gather (database.types.ts:9974, 18065).
- **D-22:** User runs only: `pnpm --filter web test upload-actions` (regression + new Phase 45 tests), `pnpm --filter web typecheck` (catches any miss in projection / interface widening), and `pnpm --filter web build`. No DB commands.

### Out of scope / deferred

- Phase 46 (Unmatched POs route) — `/home/{accountSlug}/shipments/unmatched-pos`. Manual-map UI lives there. The Phase 44 in-app notification link already points there as a placeholder.
- Phase 47 (Path A auto-link) — when a PO is created later with a matching `po_number`, retroactively flip qualifying unmatched shipments to `po_link_status = 'matched'` and link them.
- Hierarchy / MBL / Export / LSP-entity surfaces — not extended in this phase (D-17).
- Pill i18n — D-02 explicitly defers to a future i18n sweep.
- Search by `raw_po_reference` on Shipment List — current search OR-clause hits `po_number, shipment_number, container_number` only. Adding `raw_po_reference` to search is a Phase 46 concern (mapping view) and out of scope here.

### Folded todos

- None applicable. `gsd-tools list-todos` was not consulted because no todos under `.planning/todos/pending/` mention pill, po_link_status, raw_po_reference, or unmatched. Researcher may double-check during planning.

### Claude's discretion

- Internal helper variable names in the new confirm-loop branch (`shipmentInsertPayload`, etc.) — implementer's call.
- Exact Tailwind spacing class for the inline raw_po_reference (`ml-2` vs `ml-1.5`) — implementer can match existing list-cell rhythm.
- Whether the `<PoLinkStatusPill />` exposes a `className` prop for caller overrides — yes if it makes the detail-header layout cleaner, no otherwise.
- Test file naming if a new file proves redundant with the Phase 44 sibling — implementer can append to `upload-actions.po-optional.test.ts` instead of creating a third file.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Direct phase inputs
- `.planning/ROADMAP.md` — Phase 45 section (goal, depends-on, requirements POOPT-PILL-01..05, 5 success criteria).
- `.planning/REQUIREMENTS.md` lines 42–48 (POOPT-PILL definitions) and lines 115–119 (status table).
- `.planning/phases/43-schema-foundation/43-CONTEXT.md` — Phase 43 schema decisions (nullable `po_number`, `shipment_po_link_status` enum default `'matched'`, `raw_po_reference` text column, NULL-guard on the auto-link trigger).
- `.planning/phases/43-schema-foundation/43-02-migration-SUMMARY.md` — confirms enum default `'matched'` (relied on by D-07).
- `.planning/phases/44-upload-parser-notification-service/44-CONTEXT.md` — Phase 44 decisions, especially D-01..D-08 (parser status union extension), D-06/D-07 (shipmentId dedup carry), D-19 (Phase 45 owns the upsert path).

### Confirm action (the file being modified)
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (~923 lines)
  - Lines 765–768: `confirmTemplateImport` declaration.
  - Lines ~826–836: existing Phase 44 placeholder `continue` for `'no_po'`/`'unmatched'` — replace with D-04/D-05/D-06 branch.
  - Lines ~840–910: existing `'create'` branch (calls `createShipment` + milestone update + `po_shipment_links` upsert). Stays byte-identical.
  - The existing `'update'` branch is the model for the D-06 update path.

### Persistence helpers (NOT modified, but read for reference)
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts:95–140` — `createShipment` helper. Phase 45 does NOT modify this; the new branch inserts directly.

### List rendering (modified)
- `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx:122` — PO cell render line.
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts`
  - Lines 13–25: `ShipmentListItem` interface (widened per D-16).
  - Lines 180–185: list query projection string (extended per D-15).
  - Lines 239 + 269: `.map()` shapers (thread new fields per D-16).
- `apps/web/app/home/[account]/shipments/page.tsx` — server component that calls `getShipmentListData`. No change needed.

### Detail rendering (modified)
- `apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx`
  - Line 84: page title (D-12).
  - Line 117: breadcrumb (no change — already uses `shipment_number || po_number`).
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx:50–60` — header card "PO Number" row (D-13).
- `apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-queries.ts:88–95` — already `select('*')`; verify only.

### New file
- `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` — D-01.

### UI primitives
- `packages/ui/src/shadcn/badge.tsx` — variants used: `warning` (amber, exact spec match), `secondary` (closest grey). NOT modified.

### Generated types
- `apps/web/lib/database.types.ts`
  - Line 9974, 10008, 10042: `po_link_status` column type.
  - Line 9976, 10010, 10044: `raw_po_reference` column type.
  - Line 18065, 18937: `shipment_po_link_status` enum values `["matched", "unmatched", "no_po"]`.

### Test surfaces
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts` — extend with Phase 45 confirm-loop tests (D-18).
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts` — 9 baseline tests stay green (regression).
- New file (likely): `apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx` — D-19.

</canonical_refs>

<code_context>
## Reusable Assets and Patterns

- **`@kit/ui` Badge** (`packages/ui/src/shadcn/badge.tsx`) — `warning` variant matches spec amber exactly (`border-orange-500/50 text-orange-600 bg-orange-500/10`). `secondary` variant is the chosen grey. No new variant needed.
- **Phase 44 batched-lookup pattern** (`upload-actions.ts:588–610`) — already in place; no modification.
- **Existing 'create' branch** in `confirmTemplateImport` — model for the new branch's milestone-field application step.
- **Detail page breadcrumb fallback** (`page.tsx:117`) — `shipment.shipment_number || shipment.po_number` is the established pattern; D-12 mirrors it for the title.
- **`Tables<'shipments'>` from `database.types.ts`** — auto-typed; detail path inherits new columns via `select('*')`. Only the explicit list-projection select string needs the manual extension.
- **Existing test mocks** in `upload-actions.po-optional.test.ts` — already mock `createUploadNotificationService` and `createNotificationsService`. New tests can reuse the same harness.

</code_context>

<deferred>
## Noted for Later

- **Phase 46 (Unmatched POs route)** — dedicated `/shipments/unmatched-pos` view with manual mapping. Phase 44 in-app notification already links here.
- **Phase 47 (Path A auto-link)** — retroactive linking when a matching PO is created later.
- **Hierarchy / MBL / Export / LSP-entity projections** — extend with `po_link_status` + `raw_po_reference` so pills can render on those surfaces. Likely a v1.13 sweep.
- **Pill i18n** — move `Unmatched` / `No PO` labels into a `purchase-orders` or `teams` namespace when the next i18n sweep happens.
- **Search by `raw_po_reference`** on Shipment List — currently only `po_number, shipment_number, container_number`. Phase 46 may extend.
- **Audit-log enhancement** — if the new confirm-branch doesn't naturally produce an audit row via existing trigger, consider whether `po_link_status` transitions deserve their own audit-log field-name entry. Researcher to clarify D-08.

</deferred>
