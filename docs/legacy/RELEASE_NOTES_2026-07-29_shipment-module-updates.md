# Release Notes — Shipment Module Updates (29 Jul 2026)

**Module:** Shipments
**Branch:** `feature/shipment-filters-lsp` (off `develop`) — *not yet merged*
**Status:** Code complete · typecheck + lint clean · shipment unit suite passing (103 tests) · manually verified in-app

---

## 1. LSP filter added to the shipment list (and Buffer Status filter removed)

### LSP filter
A new **LSP** filter on the shipment list panel, placed before **ETA From**.

- Searchable dropdown (type to filter by name) listing the account's vendor relationships (LSPs), sourced the same way as the rest of the shipment module's counterparty data.
- Selecting an LSP narrows the list to shipments shared with that LSP (`vendor_relationship_id`); it's a real DB-level filter, so it doesn't slow down the paginated list.
- For LSP-type accounts (viewing their own shipments) the dropdown is empty by design — the filter is only meaningful from the shipper side — and degrades gracefully rather than erroring.

### Buffer Status filter — removed
The Buffer Status dropdown (Red/Amber/Green by days-to-target) was removed. It had no other consumer in the app — the At Risk badge already shows its own day count independently — so the field and its filtering logic were fully cleaned up rather than left disabled.

**Filter panel order is now:** LSP → ETA From → ETA To → Destination.

**No database migration** — the LSP filter reads existing `vendor_relationships` data; Buffer Status removal is a query/UI change only.

📄 Full detail: `docs/SHIPMENT_LSP_FILTER.md`

---

## 2. Comments & Tasks on the shipment detail page

A new **Comments** tab on the shipment detail page, next to Audit Log — modelled on the existing Invoice Validation comments/tasks feature.

### Comments
- Post a plain comment, scoped either to **the shipment** or to **a specific linked PO**.
- **PO-specific comments are shared:** a comment attached to a PO shows up — and can be replied to — on *every* shipment linked to that same PO, not just the one it was posted from. If a PO splits across multiple shipments, a note left on one is visible to whoever's looking at any of the others.
- No assignee on plain comments (assignment is a task-only concept — see below). Scope selection sits above the comment box.

### Tasks ("Create Task")
- A **Create Task** button opens a dialog to turn a note into an actionable item: description, the same Shipment/PO scope, a **required** assignee, an optional due date, and an optional category (with inline "add new category").
- **Assignee** is a searchable dropdown grouped into the account's own **Team Members** and its **LSP Partners** — same grouping the invoice task system uses.
- Tasks carry a status (Open → In Progress → Resolved/Cancelled) with a status control on each task card, and a "Resolved by … on …" attribution once closed.
- An **All / Comments / Tasks** filter and an open-task-count badge sit above the thread, matching the invoice module's layout.

### Good to know (Comments & Tasks)
- **Database migration required** — new `shipment_comments` table (RLS-protected: visibility follows the shipment/PO the same way it's scoped everywhere else in the module) plus a follow-up migration adding the task fields. Both are included and applied.
- Reuses the existing `task_status` enum and `task_categories` table from the invoice module rather than duplicating them; `task_categories`' write policies were broadened so shipment-only users (without an `invoices.*` permission) can create categories too.
- **No email or in-app notification is sent** on task creation, assignment, or resolution — this is a silent feature for now. (The invoice task system it's modelled on doesn't send real emails either, for reference — only in-app notifications, which this shipment version doesn't yet have.)
- No threaded replies, task categories auto-seeding, or admin override-with-reason flow — those exist in the invoice module but weren't carried over here as they weren't requested.

---

## 3. "Final Mile" renamed to "Destination"

Purely a label change — every place the UI showed **"Final Mile"** now reads **"Destination"**:

- The **filter tab** on the shipment list.
- The milestone timeline section header on the shipment detail page: **"Destination — 4 milestones"**.
- The same milestone header on the container detail page.
- The empty-state message for that tab ("No shipments in destination.").
- The exported filename slug (`…-destination-…` instead of `…-final-mile-…`).

**No database migration** — the internal `final_mile` value (the `shipment_phase` enum, `phase` column, query filters, RLS) is unchanged; only user-facing text was updated. Existing links, filters, and exports keyed on the internal value continue to work exactly as before.

---

## Testing
- ✅ Shipment unit suite: **103/103 passing**; `tsc --noEmit` clean; lint clean (no new errors — only pre-existing `any`-cast warnings at established client-type boundaries).
- ✅ LSP filter manually verified: search narrowing, selection filtering the list, "Clear all", and the empty-dropdown case on an LSP account.
- ✅ Comments/Tasks manually verified: PO-scoped comment created on one shipment and confirmed visible + replyable from a second shipment sharing the same PO; task created with an LSP-account assignee, category created inline, status changed to Resolved with correct "Resolved by" attribution after a full page reload.
- ✅ Destination rename verified — no remaining "Final Mile" text anywhere in the shipment module.

## Not included (separate follow-ups)
- Email or in-app notifications for task assignment/resolution/replies.
- Threaded replies on comments/tasks.
- PO-side (Purchase Order detail page) comment visibility — by design, PO-specific comments live only on the shipments linked to that PO, not on the PO page itself.
- Any change to the underlying `final_mile` phase/enum value — this release is a display-only rename.
