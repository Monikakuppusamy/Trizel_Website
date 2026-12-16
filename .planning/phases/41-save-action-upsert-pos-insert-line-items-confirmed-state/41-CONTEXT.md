# Phase 41: Save Action — Upsert POs + Insert Line Items + Confirmed State - Context

**Gathered:** 2026-04-26
**Status:** Ready for planning

<domain>
## Phase Boundary

Wire the Phase 40 preview's "Confirm Upload" button to a `confirmPoUpload(...)` server action that persists every error-free `ParsedPo` from the in-component state, then transitions `flowState` from `preview → confirmed` and renders an "Upload Complete" surface with `X created, Y updated, Z errors` and a "View Purchase Orders" link.

Persist semantics per PO:
- **Path C (SELECT-then-INSERT/UPDATE in TS, no upsert SQL keyword)** — for each PO, SELECT id WHERE account_id=? AND po_number=? AND `coalesce(revision,'')=coalesce(?,'')`; if found → UPDATE existing row; if not found → INSERT new row. NULL revision is normalized via `coalesce(...,'')` so a re-upload of "PO-001 with no revision" matches the existing "PO-001 with no revision" row instead of inserting a duplicate (which a naive ON CONFLICT (account_id, po_number, revision) would do, since Postgres treats every NULL as distinct in unique constraints).
- Header + line-items (`delete-then-insert` under `purchase_order_id`) atomically wrapped in a per-PO **PL/pgSQL RPC** (SECURITY INVOKER) returning `(po_id uuid, was_insert boolean)`. This eliminates partial state if the line-items insert fails after the header upsert.
- POs persist sequentially in input order via a `for-of` loop in the action; each RPC call's outcome is tallied into `created`/`updated` counts; per-PO failures are caught and pushed into `errors: string[]` as `"<po_number>: <reason>"`.
- INSERT path sets `po_type = 'local_pick'` and `status = 'active'` (matches `savePurchaseOrder` single-PO behavior); UPDATE path does NOT touch `po_type` or `status` (preserves manual edits per SAVE-04).
- `revalidatePath('/home/[account]/purchase-orders')` after the loop completes so the PO list reflects the new/updated rows when the user clicks "View Purchase Orders".

Files touched this phase:
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` — append a pure `confirmPoUpload(client, pos, accountId, userId)` function (no `'use server'` directive at file or function level, per Phase 39 D-18). It loops error-free POs, calls the per-PO RPC, tallies results, returns `{ created, updated, errors }`.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` — append the `'use server'` wrapper `confirmPoUploadAction` mirroring `parsePoUploadAction`'s `enhanceAction + Zod schema + has_permission RPC + discriminated-union return` shape.
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` — fill the existing `if (flowState === 'confirmed') return null` branch with the success surface; wire Confirm button onClick to call the action via `useTransition` (separate from the parsing transition); add `Link` to PO list.
- `apps/web/supabase/migrations/<new>_trz13_po_save_rpc.sql` — new migration creating the per-PO RPC function `public.confirm_po_upload_one(...)`.
- `apps/web/public/locales/en/purchase-orders.json` — add i18n keys for the confirmed state copy ("Upload Complete", "{{created}} created, {{updated}} updated, {{errors}} errors", "View Purchase Orders", "Importing…", error-list header).

Files NOT touched this phase:
- `po-actions.ts` — single-PO upload flow at `/[id]/review` keeps its own `purchase_order_line_items` write path. The new `po_line_items` table (Phase 0 migration) is the multi-PO target — separate table, separate code path.
- Phase 39 parser exports — frozen.
- Phase 40 preview JSX — left intact; only the Confirm button's onClick + a new `isConfirming` boolean wire into the parent component.

Out of scope for Phase 41:
- Audit trail of who confirmed which upload — no DB column added; `created_by` / `updated_by` are already trigger-set by `purchase_orders_set_user_tracking`.
- Storage upload of the original `.xlsx` file in the bulk path — `raw_file_url` / `raw_file_name` stay NULL on bulk INSERT (single-PO flow continues to fill them).
- Per-PO undo / partial rollback after confirmation — once committed, user re-uploads to fix.
- Background processing / queueing — synchronous server action returns within a few hundred ms for typical Lovisa upload (3 POs × 50 line items).
- Retry logic on transient RPC failures — surfaced in `errors[]`, user re-confirms.
- Linked-shipment carry-over from upload to created PO — separate feature.
- Pricing / currency normalization on persist — saved verbatim from validated values.

</domain>

<decisions>
## Implementation Decisions

### Upsert key resolution

- **D-01: Path C (SELECT-then-INSERT/UPDATE in TS), no upsert SQL keyword.** For each PO: SELECT id FROM purchase_orders WHERE account_id = $1 AND po_number = $2 AND coalesce(revision, '') = coalesce($3, ''). If a row matches → UPDATE that id with the new header fields. If no row matches → INSERT a fresh row. Path C avoids a migration to either drop revision from the unique constraint (Path A) or add an expression-indexed unique on `coalesce(revision, '')` (Path B). The existing schema invariant from Phase 24 D-18 ("same PO number with different revisions are separate records") survives intact: revision='A' and revision=NULL are still distinct rows. Cost: one extra SELECT per PO (~20 ms each). Typical Lovisa upload of 3 POs → ~60 ms total overhead — negligible vs the line-items INSERT round-trip.

- **D-02: NULL-revision is normalized via `coalesce(revision, '')` on BOTH sides of the lookup predicate.** Direct equality on `revision = NULL` always returns UNKNOWN in Postgres, so two re-uploads of "PO-001 with blank revision" would otherwise insert duplicates. The coalesce pattern treats blank revision as the empty string for matching purposes only; the persisted column value remains NULL (we don't write '' into the column — preserves the existing convention that NULL means "no revision"). Implementation note: this lookup is INSIDE the per-PO RPC (D-09), so the SELECT runs server-side with the caller's RLS context.

- **D-03: Trust Phase 39 for in-batch deduplication.** Phase 39 D-01..D-04 already emit a "Conflicting header value" error when two upload rows share the same po_number with different headers, AND Phase 39 groups all rows with the same po_number into a single `ParsedPo`. So a clean upload's `ParsedPo[]` is unique by po_number by construction. NO defensive `Map<po_number, ParsedPo>` reduction at the top of `confirmPoUpload` — the parser owns the contract; the save action trusts it.

### INSERT vs UPDATE detection

- **D-04: INSERT/UPDATE classification comes from the Path C SELECT — no extra round-trip.** When the SELECT in D-01 returns no row, the per-PO RPC takes the INSERT branch and returns `was_insert = true`. When it returns a row, the RPC takes the UPDATE branch and returns `was_insert = false`. The TS caller tallies: `if (rpc.was_insert) created++ else updated++`. NO Postgres `xmax = 0` trick (system-column gymnastics, fragile across PG versions, hard to surface through Supabase JS), NO separate count query, NO RETURNING clause parsing.

### Atomicity & per-PO failure

- **D-05: Per-PO PL/pgSQL RPC (SECURITY INVOKER) for header+line-items atomicity.** A new migration creates `public.confirm_po_upload_one(p_account_id uuid, p_po_payload jsonb, p_line_items jsonb) returns table(po_id uuid, was_insert boolean)`. Inside the function: (1) SELECT id by D-02 lookup; (2) If found, UPDATE header (excluding po_type and status — D-08); else INSERT a fresh row with po_type='local_pick', status='active' (D-08). (3) DELETE FROM po_line_items WHERE purchase_order_id = po_id AND account_id = p_account_id. (4) INSERT line items from p_line_items jsonb in input order. (5) RETURN po_id + was_insert. Because Postgres wraps function bodies in implicit transactions, any error in step 3 or 4 rolls back step 1/2 — no orphan PO row, no partial line items. SECURITY INVOKER (NOT DEFINER) so RLS still enforces account scope on every operation; the wrapper's `has_permission` pre-check is the auth layer, RLS is the defense in depth.

- **D-06: Sequential per-PO loop in TS, NOT Promise.all.** The action body iterates `errorFreePos` with `for (const po of errorFreePos)` and awaits each RPC call. Predictable error attribution (errors[] preserves input order), simpler logging, easier debugging at execution time. Lovisa's typical 3-PO upload with sequential RPC calls completes in well under 1 second total. Promise.all would couple all failures to the first await rejection and complicates per-PO error capture for marginal latency improvement on a 3-PO workload.

- **D-07: errors[] string format is `"<po_number>: <reason>"`.** Examples: `"PO-001: line items insert failed (constraint violation)"`, `"PO-002: RPC timeout after 5s"`. The TS catch around the RPC call captures `err.message` and prefixes with the PO number. SAVE-03's contract is `errors: string[]` — string-typed by spec, NOT a structured object — so we keep that shape but include the PO number in the string for confirmed-state UI rendering (D-13). The orphan `__no_po__` ParsedPo can never enter this loop (Phase 39 D-14: it always carries errors and is filtered out before the loop).

### INSERT path defaults

- **D-08: INSERT path sets `po_type = 'local_pick'` and `status = 'active'`. UPDATE path touches NEITHER.** Per SAVE-04: "On INSERT (new PO Number), the upload flow sets `po_type = 'local_pick'` by default. On UPDATE (existing PO Number via upsert), `po_type` is NOT overwritten." We extend the same posture to `status`: bulk-uploaded POs join the workflow at 'active' (matches single-PO `savePurchaseOrder` at po-actions.ts:148 — bulk upload has all required header data). On UPDATE, the existing status is preserved so a manually-promoted-to-'shipped' PO doesn't snap back to 'active' from a re-upload. The RPC implementation: INSERT INTO purchase_orders (..., po_type, status, ...) VALUES (..., 'local_pick', 'active', ...) on the INSERT branch; UPDATE purchase_orders SET <header fields only — NOT po_type, NOT status, NOT created_at, NOT created_by> WHERE id = ... on the UPDATE branch. `updated_by` and `last_modified` are set automatically by the existing `purchase_orders_set_user_tracking` and `purchase_orders_update_last_modified` triggers — RPC does not set them explicitly.

- **D-09: `raw_file_url` and `raw_file_name` stay NULL on bulk INSERT.** The bulk multi-PO upload does NOT persist the original `.xlsx` to Supabase Storage in this phase (single-PO flow at `/[id]/review` does, via `createDraftPurchaseOrder`). Adding storage upload here would (a) require the `pos: ParsedPo[]` action to also receive the `File`, (b) require a Storage bucket convention for multi-PO uploads, (c) be out-of-scope for the SAVE-* requirements. On UPDATE path, existing `raw_file_url` and `raw_file_name` are preserved (the RPC's UPDATE SET list excludes them). Future phase can layer Storage persistence onto the action without changing the RPC signature.

### Confirmed state UI

- **D-10: Confirmed state JSX is inline in `po-upload-page.tsx`, filling the existing `if (flowState === 'confirmed') return null` branch.** Same file, same component, same data-test convention as Phase 36/40. Spec sketch at `.planning/GSD_TRZ13_MultiPO_Upload.md` lines 449-456 lives where Phase 36 D-12 originally scaffolded it. Returning a fully separate component file would split state ownership awkwardly; toast-and-redirect (alternative considered) would skip the spec-required confirmed UI.

- **D-11: Title stays `Upload Complete` verbatim regardless of errors[].length.** Sub-title rendering is the conditional surface — when errors.length === 0 the page shows ✓ + counts only; when errors.length > 0 the page shows ✓ + counts + a destructive-tone Card listing each errors[] entry verbatim. NO conditional title swap to "Partial Upload" or "Upload Completed with Errors". Rationale: (a) verbatim spec sketch wording, (b) successful POs ARE in the database so the upload IS complete; partial-failure context is signal in the body, not the headline.

- **D-12: View Purchase Orders button is `<Link href="/home/${accountSlug}/purchase-orders">` + server-side `revalidatePath('/home/[account]/purchase-orders')` after the loop.** Mirror of `savePurchaseOrder` at `po-actions.ts:187`. Native Next.js prefetch, no full document reload, fresh data guaranteed by the revalidate call. NO `router.push` (we want declarative navigation), NO plain `<a>` (overkill given revalidate). The button uses Phase 40's i18n posture: `<Trans i18nKey="purchase-orders:upload.confirmed.viewButton" defaults="View Purchase Orders" />`.

- **D-13: Errors-non-empty UI surfaces a destructive-tone Card under the counts line, listing each errors[] entry as a bullet.** Layout: ✓ icon + "Upload Complete" heading → muted-text counts line "{{created}} created, {{updated}} updated, {{errors}} errors" → if errors.length > 0, a Card with `bg-destructive/5 border-destructive/20`, header "{{count}} POs failed to save:", body `<ul>` of each errors[] string. View Purchase Orders button below regardless. Each errors[] entry is rendered with `data-test="po-confirmed-error-row"` and a `data-error-index={i}` attribute for e2e assertions.

- **D-14: Confirm button uses `useTransition` for the running state.** A second `useTransition` call (separate from Phase 40's parsing transition) tags the confirm action: `const [isConfirming, startConfirming] = useTransition();`. While `isConfirming === true`: button is disabled, label swaps to "Importing…" via i18n key, Loader2 spinner renders inside. Cancel button stays enabled during isConfirming (clicking it is best-effort: in-flight RPCs that already committed won't reverse, but UI returns to empty and confirmed state never renders). The confirm button's full disabled predicate becomes: `disabled={isBlocked || isParsing || isConfirming || pos.length === 0}`.

### Action shape & file location

- **D-15: Pure `confirmPoUpload` function lives in `po-upload-actions.ts`; `'use server'` wrapper `confirmPoUploadAction` lives in `po-upload-page-actions.ts`.** Direct mirror of Phase 40 D-12's split (parsePoUpload pure / parsePoUploadAction wrapper). Phase 39 D-18 forbids file-level `'use server'` on `po-upload-actions.ts`; this phase does not violate that. The wrapper signature: `confirmPoUploadAction({ accountId, pos })` via `enhanceAction` with a Zod schema. The pure function signature: `confirmPoUpload(client, pos, accountId, userId)` — takes injected SupabaseClient so it's unit-testable without mocking the auth boundary.

- **D-16: Server-action return shape is a discriminated union mirroring Phase 40.** `{ success: true; created: number; updated: number; errors: string[] } | { success: false; error: 'forbidden' | 'invalid_input' }`. The `forbidden` code is returned when `has_permission(user, accountId, 'purchase_orders.manage')` is false (matches Phase 40 CR-01 hardening). The `invalid_input` code is returned when the Zod schema rejects the payload (e.g. malformed `pos`). The success branch's `errors[]` is the per-PO failure list from D-07 — these are NOT auth/permission errors; they are downstream RPC failures during persistence. Client maps the discriminated union: `success: false` → toast (`forbidden` → "You don't have permission to upload POs"; `invalid_input` → "Upload payload was rejected — please try again"), `success: true` → confirmed state with counts and embedded errors[].

- **D-17: Server-side defensive filter — `errorFreePos = pos.filter(p => p.errors.length === 0 && p.po_number !== '__no_po__')`.** Phase 40 D-06 already gates the client-side button when ANY PO has errors, so in normal flow the input array is already error-free. But the server action is independently callable (no client gate prevents a direct API call), so we re-filter inside `confirmPoUpload` to enforce the SAVE-01 contract regardless of client behavior. The `__no_po__` exclusion is belt-and-suspenders: Phase 39 D-14 makes the orphan always carry errors, so it'd already be filtered out by the errors check, but the explicit po_number check makes the intent obvious. If `errorFreePos.length === 0` after filtering: return `{ success: true; created: 0; updated: 0; errors: [] }` immediately — no RPC calls, no revalidatePath needed.

- **D-18: Zod schema for `confirmPoUploadAction` payload.** Schema: `z.object({ accountId: z.string().uuid(), pos: z.array(parsedPoSchema).min(1) })` where `parsedPoSchema` is a structural validator matching the `ParsedPo` shape (po_number string, header object, line_items array, errors+warnings arrays). The schema lives co-located with the action in `po-upload-page-actions.ts`. The `pos.min(1)` enforces non-empty input — catches the edge case where Phase 40 D-11's "No POs found" branch gets bypassed somehow. Detailed Zod shape lives in the plan; CONTEXT scope ends at "validate enough to enforce SAVE-* contracts and reject malformed direct API calls".

### data-test conventions

- **D-19: Phase 41 adds the following `data-test` attributes** (continues Phase 36 D-16 / Phase 40 convention):
  - Confirmed page root: `data-test="po-confirmed-page"`
  - Counts line: `data-test="po-confirmed-counts"` with `data-created`, `data-updated`, `data-errors` attributes for e2e count-readout
  - Errors card (when errors.length > 0): `data-test="po-confirmed-errors-card"`
  - Each error row: `data-test="po-confirmed-error-row"` with `data-error-index={i}`
  - View Purchase Orders button: `data-test="po-confirmed-view-btn"`
  - Importing state spinner: `data-test="po-confirming-spinner"`

### i18n keys

- **D-20: New i18n keys in `apps/web/public/locales/en/purchase-orders.json` under `upload.confirmed`** (continues Phase 40 i18n posture):
  - `upload.confirmed.title`: "Upload Complete"
  - `upload.confirmed.counts`: "{{created}} created, {{updated}} updated, {{errors}} errors"
  - `upload.confirmed.viewButton`: "View Purchase Orders"
  - `upload.confirmed.errorsHeader`: "{{count}} POs failed to save:"
  - `upload.actions.importing`: "Importing…"
  - All visible JSX uses `<Trans i18nKey="purchase-orders:upload.confirmed.*" />`. Toast strings (auth failures only) use `t(...)` with namespace.

### Claude's Discretion

- **Per-PO RPC SQL shape.** Recommended: `public.confirm_po_upload_one(p_account_id uuid, p_user_id uuid, p_po jsonb, p_line_items jsonb) returns table(po_id uuid, was_insert boolean)`. The `p_user_id` is passed explicitly (NOT relied on via `auth.uid()` inside the function) because SECURITY INVOKER + an explicit user_id parameter makes the intent obvious in code review and lets the function be called from non-action contexts in the future. Plan-phase will draft the full SQL; CONTEXT only locks the signature shape. Alternative — a `confirm_po_upload(account_id, user_id, payload jsonb[])` whole-batch function — was rejected because partial-failure semantics with savepoints add complexity that the per-PO + sequential TS-loop approach (D-05/D-06) already handles cleanly.

- **errorFreePos filter implementation.** Inline `pos.filter(p => p.errors.length === 0 && p.po_number !== '__no_po__')` at the top of `confirmPoUpload`. No separate helper unless reused — D-17 is the only caller.

- **Tally accumulator shape.** A simple `let created = 0; let updated = 0; const errors: string[] = []` triplet inside the loop. Not a `Result<T>` newtype — adds layering for no payoff in this scope.

- **revalidatePath argument.** `revalidatePath('/home/[account]/purchase-orders')` — exact string from `savePurchaseOrder` at `po-actions.ts:187`. The literal `[account]` is Next.js App Router's canonical form for revalidating the dynamic segment. Does NOT need to be substituted with the actual slug.

- **Confirm button onClick wiring.** `onClick={() => startConfirming(async () => { ... })}` inside the existing preview JSX in po-upload-page.tsx. No extracted handler unless re-used; the body fits in one block. After successful return: `setFlowState('confirmed')` + `setUploadResult(result)` (new state holding `{ created, updated, errors }` for confirmed-state rendering).

- **New piece of state in po-upload-page.tsx.** `const [uploadResult, setUploadResult] = useState<{ created: number; updated: number; errors: string[] } | null>(null);`. Set on action success; read by the confirmed-state JSX. Reset on `handleCancel` (per Phase 40 D-07 reset posture). Confirmed state doesn't have a Cancel button per spec sketch — once confirmed, the only path forward is "View Purchase Orders" (or browser back / nav away).

- **handleConfirm function shape.** Pseudocode: `function handleConfirm() { startConfirming(async () => { const result = await confirmPoUploadAction({ accountId, pos: parsedPos }); if (!result.success) { toast.error(result.error === 'forbidden' ? t('upload.errors.forbidden') : t('upload.errors.invalidInput')); return; } setUploadResult({ created: result.created, updated: result.updated, errors: result.errors }); setFlowState('confirmed'); }); }`. WR-01-style stale-result discard from Phase 40 is NOT needed for confirm — the user can't trigger a second confirm before the first settles (button is disabled during isConfirming).

- **Cancel during isConfirming UX.** Cancel button stays enabled. Clicking it: bumps Phase 40's `requestIdRef` (so any late-arriving parse result is discarded), sets `flowState='empty'`, clears `parsedPos`, `currentFile`, `uploadResult`. The in-flight RPC's already-committed POs are NOT reverted — committed data stays committed. This is acceptable per the spec's persistence semantics: cancelling AFTER pressing confirm is "I changed my mind about staying on this page", NOT "I changed my mind about the upload". User can always navigate to PO list and delete/edit from there.

- **Tests scope.** Plan-phase will own test breakdown; CONTEXT scope: (a) unit tests for `confirmPoUpload` pure function with a mocked SupabaseClient (verifies error-free filter, sequential ordering, error format, count tallying); (b) integration test for the RPC via the Supabase test client (verifies INSERT vs UPDATE branching, transactional rollback on line-items failure, NULL revision matching); (c) e2e test for the full flow (Phase 40 preview → confirm → confirmed state → click View → land on PO list with new rows visible).

- **Migration filename.** `<timestamp>_trz13_po_save_rpc.sql`. Created via `pnpm --filter web supabase migration new trz13_po_save_rpc` (per the user's standard workflow). Apply via `pnpm --filter web supabase db push` — operator-only; **the planner agent must surface the migration command but never execute it**, per the user's locked feedback rule.

### Folded Todos

(No todos folded — todo-match returned no relevant items for this phase.)

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 9 "Save Action: Upsert POs + Insert Line Items (25 min)" lines 430-464 — file path, algorithm sketch, confirmed-state UI sketch, 6 pass criteria.
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Verification Matrix lines 468-483 — tests #1 (single PO × 3 line items), #2 (multi-PO 3×5), #3 (upsert behavior), #12 (po_type default).

### Roadmap + requirements
- `.planning/ROADMAP.md` §Phase 41 lines 270-290 — 6 success criteria. D-01..D-20 map back to SC #1-#6.
- `.planning/REQUIREMENTS.md` §SAVE-01 line 51 — upsert on `(account_id, po_number)` semantics. D-01 implements via Path C with NULL-revision normalization.
- `.planning/REQUIREMENTS.md` §SAVE-02 line 53 — line-items full-replace under `purchase_order_id`. D-05 implements inside the per-PO RPC.
- `.planning/REQUIREMENTS.md` §SAVE-03 line 55 — confirmed state with counts + View Purchase Orders link. D-10..D-13 implement.
- `.planning/REQUIREMENTS.md` §SAVE-04 line 57 — `po_type='local_pick'` on INSERT, preserve on UPDATE. D-08 implements (and extends to `status`).

### Schema files (DB target tables)
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` — `purchase_orders` table including the `unique(account_id, po_number, revision)` constraint at line 54 (the constraint that drove the Path C decision); `po_type` enum with default `'ex_china'` at line 38 (D-08 explicitly overrides to `'local_pick'` on INSERT); `status` enum with default `'draft'` at line 39 (D-08 explicitly overrides to `'active'` on INSERT). Also the auto-set triggers (`purchase_orders_set_user_tracking`, `purchase_orders_update_last_modified`) that handle audit columns automatically.
- `apps/web/supabase/schemas/71-purchase-orders-permissions.sql` — `can_manage_purchase_orders(uuid)` and `purchase_orders.manage` permission enum value used by the wrapper's `has_permission` call.
- `apps/web/supabase/schemas/72-purchase-orders-rls.sql` — RLS policies that the SECURITY INVOKER RPC inherits.
- `apps/web/supabase/migrations/20260421090900_trz13_po_upload_schema.sql` — Phase 0 migration that (a) added `order_date`, `supplier`, `currency`, `required_delivery_date` columns to `purchase_orders` (Phase 41 writes `order_date`, `supplier`, `currency` on both INSERT and UPDATE — `required_delivery_date` stays NULL since template doesn't carry it), (b) created the new `po_line_items` table with columns `account_id`, `purchase_order_id`, `item_no`, `supplier_item_no`, `description`, `qty`, `unit_price`, `pick_warehouse`, `created_at`. **Critical: Phase 41 writes line items to `po_line_items`, NOT `purchase_order_line_items`.** The two tables coexist; single-PO `/[id]/review` flow keeps writing to `purchase_order_line_items`.

### Upstream phase contexts (consumed by this phase)
- `.planning/phases/39-parser-group-by-po-number/39-CONTEXT.md` — D-14 locks `__no_po__` as always-errored (D-17 inherits the natural-filter posture). D-17/D-18 lock the parser as a pure function with the `'use server'` wrapper elsewhere — D-15 mirrors. D-09 locks `ParsedPo.warnings[]` channel that Phase 41 deliberately ignores at persist time (per Phase 39 D-10: warnings never block).
- `.planning/phases/40-review-grid-ui-preview-state/40-CONTEXT.md` — D-06 locks the client-side gate (`pos.some(p => p.errors.length > 0)` → disabled Confirm); D-17 locks defensive server-side re-filter. D-12 locks the discriminated-union return shape; D-16 mirrors. CR-01 locks the `purchase_orders.manage` permission re-check inside the action wrapper. The whole `po-upload-page.tsx` 3-state-container pattern (Phase 36 D-12) gets its `confirmed` branch filled by D-10. D-09's bottom action bar pattern (Cancel + Confirm Upload) is preserved; Confirm becomes onClick-active in this phase. WR-04 locks the dual-tone color pattern (light/dark text-green-600/text-green-400) that the confirmed ✓ icon should mirror.
- `.planning/phases/36-upload-page-route-empty-dropzone/36-CONTEXT.md` — D-12 locks the 3-state literal scaffold (`'empty' | 'preview' | 'confirmed'`). D-16 locks the `data-test` convention that D-19 extends. D-17 locks the i18n posture (now Trans-component-based per Phase 40 evolution); D-20 follows.

### Sibling code (patterns to mirror)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:134-195` — `savePurchaseOrder` single-PO save action. Mirrors: (a) `'active'` on save (D-08), (b) delete-then-insert line items pattern (Phase 41 wraps in RPC instead — D-05), (c) `revalidatePath('/home/[account]/purchase-orders')` literal (D-12). NOTE: this writes to `purchase_order_line_items`, NOT the new `po_line_items` table — Phase 41 targets `po_line_items` per Phase 0 migration.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` — `parsePoUploadAction` is the structural template for `confirmPoUploadAction`. Mirror: enhanceAction signature, Zod schema convention, has_permission RPC call (line 91-111), discriminated-union return.
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:197-346` — Phase 40's preview-state JSX. Phase 41 fills lines 348 (`if (flowState === 'confirmed') return null;`) with the confirmed-state surface. WR-01 stale-result discard pattern (line 55-59, 133, 188) does NOT need replication for confirm (single-shot action, button disabled during settle).
- `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` — sibling multi-row upload page; check for an analogous "confirmed" state implementation if one exists. Plan-phase: scout this file for any post-import success surface to mirror (file metadata strip + counts + button), since Phase 40 already mirrored its preview-state JSX. If no analog exists there, the spec sketch alone is the design source.

### Downstream (post Phase 41 — informational)
- After Phase 41 ships, the multi-PO upload milestone TRZ-13 is functionally complete. POST-MERGE checklist at `.planning/GSD_TRZ13_MultiPO_Upload.md` lines 515-523 — Lovisa UAT, QA promotion, prod migration, TRZ-14 (Unmatched/No PO mapping) sequel.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- **`enhanceAction` from `@kit/next/actions`** — used by every server action in the codebase including Phase 40's `parsePoUploadAction`. Phase 41's `confirmPoUploadAction` uses the same wrapper for auth + Zod validation.
- **`getSupabaseServerClient` from `@kit/supabase/server-client`** — used inside the action; passed into the pure `confirmPoUpload` function as the injected client (D-15) for testability.
- **`getLogger` from `@kit/shared/logger`** — Phase 40 wrapper uses this with a structured ctx (`name`, `userId`, `accountId`). Phase 41 extends the pattern: `name: 'confirmPoUpload'`, includes `poCount`, `created`, `updated`, `errorCount` at completion.
- **`has_permission` RPC** — already wired at `parsePoUploadAction:91-111`. Phase 41 makes the same call with `permission_name: 'purchase_orders.manage'`.
- **`useTransition` hook** — Phase 40 already imports and uses it for parsing. Phase 41 adds a second instance for confirming. Two transitions in one component is idiomatic React 19.
- **`revalidatePath` from `next/cache`** — already used by `savePurchaseOrder:187` with the literal `'/home/[account]/purchase-orders'`. Phase 41 reuses verbatim.
- **`Trans` component from `@kit/ui/trans`** — Phase 40 fully migrated po-upload-page.tsx to Trans-based i18n. Phase 41 extends the namespace `purchase-orders` with new keys under `upload.confirmed.*`.
- **`Card`, `CardContent` from `@kit/ui/card`** — Phase 40 already uses for stat cards and No-POs-found surface. Confirmed state's optional errors-list Card reuses `bg-destructive/5 border-destructive/20` color tokens consistent with Phase 38 D-11 / Phase 40 D-02 destructive-channel posture.
- **`Loader2` from `lucide-react`** — Phase 40 uses for parsing spinner. Confirm "Importing…" state reuses.
- **`CheckCircle` from `lucide-react`** — already imported in po-upload-page.tsx (line 8) but unused in Phase 40. Phase 41 surfaces it for the confirmed state ✓ icon. Pair light/dark variants `text-green-600 dark:text-green-400` per Phase 40 WR-04.

### Established Patterns

- **Pure function + 'use server' wrapper split** — locked by Phase 39 D-18 / Phase 40 D-12. D-15 follows verbatim.
- **Discriminated-union action returns** — locked by Phase 40 D-12. D-16 follows verbatim with the additional success-path payload.
- **Account-scoped RLS via SECURITY INVOKER** — every existing RPC in `apps/web/supabase/schemas/` uses INVOKER + a `has_permission` pre-check at the action layer. D-05's RPC follows the same recipe.
- **Sequential await loops over batched data** — `savePurchaseOrder` uses sequential operations within a single PO; per-PO upload across multiple POs is new ground but the sequential-by-default posture (D-06) matches the codebase tendency.
- **Trans + t() i18n split** — locked by Phase 40 (visible JSX → Trans, toasts → t() because sonner takes plain strings). D-20 follows.
- **`data-test` per interactive element** — Phase 36 D-16 → Phase 40 → D-19. New attributes documented inline.
- **revalidatePath literal `'/home/[account]/purchase-orders'`** — established by `savePurchaseOrder:187`. Do NOT substitute `[account]` with the actual slug; Next.js wants the dynamic-segment literal for the revalidate API.

### Integration Points

- **po-upload-page.tsx state additions** — `uploadResult: { created, updated, errors[] } | null` added; `isConfirming` from a second `useTransition`; `handleConfirm` function bound to Confirm button onClick. Existing Phase 40 state stays intact.
- **po-upload-actions.ts append** — pure `confirmPoUpload(client, pos, accountId, userId)` exported alongside the existing parser exports. No reorganization of the file.
- **po-upload-page-actions.ts append** — `confirmPoUploadAction` exported alongside `parsePoUploadAction`. Same Zod schema convention, same enhanceAction recipe.
- **New migration file** — `apps/web/supabase/migrations/<timestamp>_trz13_po_save_rpc.sql`. Single function `public.confirm_po_upload_one(...)`. Apply via `pnpm --filter web supabase db push` (operator-only — never executed by the agent per locked memory feedback).
- **i18n locale file** — `apps/web/public/locales/en/purchase-orders.json` extended with the D-20 keys. No new namespace, no new locale.
- **No changes to `purchase_order_line_items`** — single-PO flow keeps that table; multi-PO targets the newer `po_line_items` table from Phase 0 migration.

</code_context>

<specifics>
## Specific Ideas

- **Spec sketch is the visual contract:** "✓ Upload Complete / 3 created, 0 updated, 0 errors / [View Purchase Orders]" — D-10..D-13 land that exact arrangement, with D-13 enriching the body when errors[] is non-empty.
- **Mirror Phase 40 hardening posture:** the same `has_permission` re-check, same Zod-bounded payload, same discriminated-union-on-failure pattern. No invented new patterns.
- **No retry, no queue, no audit beyond triggers:** intentionally minimal — TRZ-13 closes when this phase ships; sequel feature TRZ-14 owns "Unmatched/No PO mapping".

</specifics>

<deferred>
## Deferred Ideas

- **Storage upload of original `.xlsx` for bulk multi-PO uploads** — single-PO flow has it via `createDraftPurchaseOrder`. Bulk path leaves `raw_file_url` / `raw_file_name` NULL on INSERT (D-09). Future phase can add this without touching the RPC signature: a wrapper-level Storage upload before the RPC loop, then pass the storage path through the per-PO payload. Belongs in a "Multi-PO upload audit retention" phase, NOT TRZ-13.
- **Per-PO undo / rollback after confirmation** — once the loop commits, undo would require either soft-deletion columns or a reversal RPC. Out of scope for TRZ-13. Sequel feature.
- **Background processing for large uploads** — the spec is sized for ~50 line items per PO × ~3 POs per file (sub-second synchronous). If Lovisa scales to hundreds of POs per file, move to a queue. Premature optimization for v1.10.
- **Linked-shipment carry-over from upload to created PO** — separate feature; user manually links via the existing `link-shipment-dialog.tsx` after upload.
- **Per-row "Edit before save" inline editing in the preview grid** — explicitly deferred in `REQUIREMENTS.md` §Future Requirements; carried forward from Phase 40's deferred list.
- **An entry-point button on the PO list page that links to `/upload`** — Phase 36 D-03 deferral still in force. Re-evaluate after TRZ-13 Lovisa UAT.

(No reviewed-but-not-folded todos — todo cross-reference returned no matches.)

</deferred>

---

*Phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state*
*Context gathered: 2026-04-26*
