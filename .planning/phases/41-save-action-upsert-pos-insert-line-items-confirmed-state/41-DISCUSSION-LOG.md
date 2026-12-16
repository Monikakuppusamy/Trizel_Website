# Phase 41: Save Action — Upsert POs + Insert Line Items + Confirmed State - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-26
**Phase:** 41 — save-action-upsert-pos-insert-line-items-confirmed-state
**Areas discussed:** Upsert key resolution, INSERT vs UPDATE detection (folded into Path C), Atomicity & per-PO failure, Confirmed state UI shape

---

## Gray-area selection

| Option | Description | Selected |
|--------|-------------|----------|
| Upsert key resolution | Schema unique is (account_id, po_number, revision); spec says (account_id, po_number). Reconciliation paths (3-tuple, migration, SELECT-then-INSERT/UPDATE). | ✓ |
| INSERT vs UPDATE detection | Postgres xmax=0 trick, pre-SELECT batch, or PL/pgSQL RPC. | ✓ |
| Atomicity & per-PO failure | Per-PO independent vs all-or-nothing vs RPC with savepoints. | ✓ |
| Confirmed state UI shape | Inline state JSX; errors[] rendering; navigation. | ✓ |

**User's choice:** All four areas selected for discussion.

---

## Upsert key resolution

### Q1 — Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Path C: SELECT-then-INSERT/UPDATE in TS | No migration. Per-PO SELECT id by (account_id, po_number, coalesce(revision,'')); UPDATE if found, INSERT if not. Folds INSERT-vs-UPDATE detection into same round-trip. Handles NULL revision correctly. | ✓ |
| Path A: Migration + partial unique index | Add partial unique 'ON purchase_orders (account_id, po_number) WHERE revision IS NULL'; branched upsert. | |
| Path B: Migration + coalesce-based unique | Add expression-indexed unique on (account_id, po_number, coalesce(revision, '')). Single upsert path. | |

**User's choice:** Path C — SELECT-then-INSERT/UPDATE in TS.
**Notes:** Surfaced critical NULL-revision gotcha during the discussion: Postgres `UNIQUE (account_id, po_number, revision)` does NOT prevent two NULL-revision duplicates because each NULL is distinct. Path C with `coalesce(...,'')` lookup normalization is the migration-free fix.

### Q2 — In-batch duplicate handling

| Option | Description | Selected |
|--------|-------------|----------|
| Phase 39 already prevents this | Trust Phase 39 D-01..D-04 conflict detection + grouping. No defensive de-dup. | ✓ |
| Defensive de-dup in save action | Add Map<po_number, ParsedPo> reduction at the top of confirmPoUpload. | |

**User's choice:** Phase 39 already prevents this — trust the parser contract.

---

## INSERT vs UPDATE detection

**Folded into Path C** — the SELECT in D-01 returns the existing row's id when present, so INSERT vs UPDATE is determined for free without a separate query, the `xmax = 0` trick, or a RETURNING clause parse. No additional questions asked for this area.

---

## Atomicity & per-PO failure

### Q1 — Per-PO transactional integrity

| Option | Description | Selected |
|--------|-------------|----------|
| Per-PO PL/pgSQL RPC | SECURITY INVOKER function wrapping upsert + delete + insert in single PG implicit transaction. Failures roll back atomically. | ✓ |
| Best-effort cleanup in TS catch | Sequential JS-client operations; on error attempt to DELETE the PO row in catch. Less robust. | |
| Accept partial state, surface in errors[] | Leave PO row in place on line-items failure; report 'partially saved'. Worst data hygiene. | |

**User's choice:** Per-PO PL/pgSQL RPC.

### Q2 — errors[] string format

| Option | Description | Selected |
|--------|-------------|----------|
| po_number: reason | "PO-001: line items insert failed (constraint violation)". Surfaces affected PO and cause. | ✓ |
| Just the reason | "Database constraint violation". Loses PO traceability. | |
| Structured object then format at UI | Array<{ poNumber, message }>. Deviates from SAVE-03 string[] contract. | |

**User's choice:** "po_number: reason" — preserves both PO traceability and the locked errors: string[] return type.

### Q3 — Cross-PO ordering

| Option | Description | Selected |
|--------|-------------|----------|
| Sequential, in input order | for-of loop, await each RPC. Predictable error attribution, simpler logging. | ✓ |
| Promise.all parallel | Saves a few hundred ms; couples failures together; complicates per-PO error capture. | |

**User's choice:** Sequential, in input order.

---

## Confirmed state UI shape

### Q1 — Render location

| Option | Description | Selected |
|--------|-------------|----------|
| Inline in po-upload-page.tsx | Fill the existing `if (flowState === 'confirmed') return null` branch. Same file, same component. | ✓ |
| Toast + immediate redirect | Skip in-page state; sonner toast + router.push to PO list. | |
| Modal overlay over preview | Dialog over preview state; close redirects. | |

**User's choice:** Inline in po-upload-page.tsx.

### Q2 — Errors-non-empty rendering

| Option | Description | Selected |
|--------|-------------|----------|
| Same Upload Complete header + errors list | Title stays "Upload Complete"; errors[] enumerated in destructive Card under counts; View button still rendered. | ✓ |
| Conditional 'Partial success' header | Switch title when errors.length > 0. Sharper signal but breaks verbatim spec wording. | |
| Toast errors, hide them in confirmed state | Show clean counts, fire one toast per error. Loses error-record persistence. | |

**User's choice:** Same Upload Complete header + errors list.

### Q3 — View Purchase Orders navigation

| Option | Description | Selected |
|--------|-------------|----------|
| `<Link>` + revalidatePath | Server action calls revalidatePath('/home/[account]/purchase-orders'); button is `<Link>`. Native Next.js, prefetched. Mirrors savePurchaseOrder. | ✓ |
| router.push after action returns | Conflicts with inline confirmed state. | |
| Plain anchor (full reload) | Heavier, overkill given revalidatePath. | |

**User's choice:** `<Link>` + revalidatePath.

### Q4 — Confirm button running state

| Option | Description | Selected |
|--------|-------------|----------|
| Spinner + "Importing…" copy | useTransition; while isConfirming, swap label, show Loader2. Cancel stays enabled. | ✓ |
| Static label, disabled-only | Label stays "Confirm Upload", just disabled during await. Less feedback. | |
| Block whole UI with overlay | Absolute-positioned spinner. Overkill for sub-second action. | |

**User's choice:** Spinner + "Importing…" copy.

---

## Closing

| Option | Description | Selected |
|--------|-------------|----------|
| I'm ready for context | Write CONTEXT.md and proceed to /gsd-plan-phase 41. | ✓ |
| Explore more gray areas | Continue with raw_file_url policy, status-on-INSERT, etc. | |

**User's choice:** I'm ready for context.

---

## Claude's Discretion (locked into CONTEXT.md without explicit user vote)

- PO `status` on INSERT path: `'active'` (matches single-PO `savePurchaseOrder`); UPDATE path preserves existing.
- `po_type` on UPDATE path: NOT in SET clause (preserves existing per SAVE-04).
- `raw_file_url` / `raw_file_name`: NULL on bulk INSERT; UPDATE path preserves.
- File location split: pure `confirmPoUpload(client, pos, accountId, userId)` in `po-upload-actions.ts`; `'use server'` wrapper `confirmPoUploadAction` in `po-upload-page-actions.ts` (mirrors Phase 40 D-12).
- Server-action signature: `confirmPoUploadAction({ accountId, pos })` via `enhanceAction` with Zod schema, auth, `has_permission(... 'purchase_orders.manage')` re-check.
- Return shape: `{ success: true; created; updated; errors[] } | { success: false; error: 'forbidden' | 'invalid_input' }` (mirrors Phase 40 D-12).
- RPC details: `public.confirm_po_upload_one(p_account_id, p_user_id, p_po jsonb, p_line_items jsonb)` returning `(po_id uuid, was_insert boolean)`. SECURITY INVOKER. One PO per call. Sequential TS loop.
- data-test attributes per Phase 36 D-16 / Phase 40 convention: `po-confirmed-page`, `po-confirmed-counts`, `po-confirmed-errors-card`, `po-confirmed-error-row`, `po-confirmed-view-btn`, `po-confirming-spinner`.
- i18n keys under `purchase-orders:upload.confirmed.*` (title, counts, viewButton, errorsHeader) and `upload.actions.importing`.
- Migration filename: `<timestamp>_trz13_po_save_rpc.sql`. Created via `pnpm --filter web supabase migration new`. Applied via `pnpm --filter web supabase db push` — operator-only, never executed by the agent per user's locked memory feedback.

## Deferred Ideas

- Storage upload of original `.xlsx` for bulk path (raw_file_url stays NULL).
- Per-PO undo / rollback after confirmation.
- Background processing / queueing for large uploads.
- Linked-shipment carry-over from upload to created PO.
- Per-row "Edit before save" in preview grid (carried forward from Phase 40).
- Entry-point button on PO list page linking to `/upload` (Phase 36 D-03 deferral still in force).
