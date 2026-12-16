# Shipment Documents — "Uploaded by" + per-document LSP visibility

**Status:** in progress
**Goal:** In the shipment Documents section, (1) show who uploaded each document, and
(2) let the **shipper** toggle whether each of *its own* uploaded documents is visible to
the linked **LSP**. Documents uploaded by the LSP are **always** visible to the shipper.

## Decisions (confirmed)
- New shipper-uploaded docs default to **visible to LSP** (`visible_to_lsp = true`) — preserves current behavior.
- Visibility is enforced in **both** the table RLS and the **storage** RLS (a hidden doc cannot be downloaded by the LSP).
- Only the **shipper side** (the account that owns/uploaded the doc, with manage rights) can toggle.
- The cross-account doc **SELECT** policies are **replaced** (RLS permissive policies OR together, so we can't restrict additively).

## Key model fact
`shipment_documents.account_id` already records the **uploader's account** (the upload action sets it to the
uploader's workspace). So:
- **Shipper-uploaded** = `account_id == shipment.account_id` (owner).
- **LSP-uploaded** = `account_id == vendor account` (the relationship's `vendor_account_id`).
No new "uploaded-by-account" column is needed; only a visibility flag.

## DB (migration `20260623055641_shipment_document_lsp_visibility.sql`)
- [x] `alter table shipment_documents add column visible_to_lsp boolean not null default true`
- [x] `is_shipment_document_owner_party(entity_type, entity_id)` — caller is on the owner (shipper) side
- [x] `is_shipment_document_vendor_party(entity_type, entity_id)` — caller is on the vendor (LSP) side
- [x] Replace `shipment_documents_select_party`: owner sees all; vendor sees a row only if `visible_to_lsp`
- [x] Replace `shipment_documents_storage_select_party`: same rule, resolved via the doc row by `file_path`
- [x] Existing rows keep `visible_to_lsp = true` (default) → no behavior change
- Rollback: `docs/migrations-rollback/20260623055641_shipment_document_lsp_visibility.down.sql`

## Server
- [x] `uploadDocumentAction` — keeps `account_id` = uploader account; `visible_to_lsp` defaults true
- [x] `setDocumentLspVisibilityAction(accountId, documentId, visible)` — guard: `doc.account_id === accountId` (only the uploading/owning account toggles); RLS manage-party enforces the rest

## Queries / UI
- [x] Page enriches each doc with uploader name + side (`shipper`/`lsp`) + `visible_to_lsp`; passes `viewerIsOwner` + manage flag
- [x] `DocumentsSection` / `DocRow`: show "Uploaded by <name> · Shipper/LSP"; for shipper docs viewed by the owner+manage, a "Visible to LSP" switch wired to the toggle action. Container-detail page (other caller) compiles via optional fields + graceful degrade.
- [x] `pnpm --filter web typecheck` = 0

## Verification
- [x] Migration applied locally (non-destructive); types regenerated.
- [x] Typecheck clean (0 errors).
- [x] RLS simulation: LSP sees a shipper doc when `visible_to_lsp=true` (1 row), not when `false` (0 rows); shipper always sees it (1 row). Storage select policy mirrors the same predicate.
