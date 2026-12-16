# Shipment Documents + Template Upload — Change Log

**Date:** 2026-06-23
**Branch:** `feature/shipment-ratecard-fixes`
**Scope:** 3 product asks + tracking. **No DB migration required** (all fields map to existing columns).

---

## 1. Upload: clear error for unsupported file names (no sanitizing)

**Problem:** Document upload failed with an opaque `Failed to upload document` because Supabase Storage rejects object keys containing characters outside its allow-list (e.g. `report[3].pdf` → `InvalidKey`). The upload action uses the raw file name as part of the storage key.

**Fix:** Validate the file name and surface a clear, actionable message instead of sanitizing (original name preserved). Allowed set mirrors Storage's `mustBeValidKey`: letters, digits, `_`, and `/ ! - . * ' ( ) space & $ @ = ; : + , ?`.

**Files**
- `apps/web/app/home/[account]/shipments/_lib/document-validation.ts` — new `isValidStorageFileName()` + `getInvalidStorageNameChars()`.
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/upload-document-modal.tsx` — `validateAndSetFile()` blocks the file early with a toast naming the bad characters.
- `apps/web/app/home/[account]/shipments/_lib/schemas/document.schema.ts` — `UploadDocumentSchema.fileName` `.refine(isValidStorageFileName)`.
- `apps/web/app/home/[account]/shipments/_lib/server/document-actions.ts` — server guard in `uploadDocumentAction` throws a clear message (defense-in-depth).

Valid names (incl. parentheses/spaces) behave exactly as before.

---

## 2. Documents section moved under the Containers section

**Change:** On the shipment detail page, the Documents section now renders **immediately after the header card** (which ends with the collapsible Container section), before the Timeline/ETA/Audit tabs. Pure reorder — no data/query/RLS change.

**Files**
- `apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx` — moved `<DocumentsSection>` above `<ShipmentDetailTabs>`.

---

## 3. Template upload: Origin Port, Destination Port, Shipment Number/HBL/HAWB, MBL/MAWB

**Mapping (all existing columns — no migration):**
- Origin Port → `shipments.origin_location`
- Destination Port → `shipments.destination_location`
- "Shipment Number/HBL/HAWB" → relabel of the existing `shipment_number` column (key unchanged)
- MBL/MAWB → `master_bills.mbl_number`, linked via `shipments.master_bill_id` (find-or-create + link)

**Decisions applied:** MBL = find-or-create + link; header relabel = change the header (old downloaded templates must be re-downloaded); new columns placed **immediately after "Shipment Number/HBL/HAWB"** (identifiers + route grouped together).

**Column order:** PO Number · Shipment Number/HBL/HAWB · **MBL/MAWB · Origin Port · Destination Port** · Container Number · …dates… (17 columns).

**Files**
- `apps/web/app/home/[account]/shipments/_lib/template-columns.ts` — relabelled `shipment_number`; inserted `mbl_number` ("MBL/MAWB"), `origin_location` ("Origin Port"), `destination_location` ("Destination Port") after the shipment number. Now 17 columns.
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`
  - New `findOrCreateMasterBillId(client, accountId, mblNumber, userId, logger)` — RLS-safe (`master_bills` insert/select gated by `can_manage_shipments`), **exception-safe** (whole body in try/catch; any failure resolves to null and is logged), null/blank-safe, and race-safe (re-selects on the unique-index conflict).
  - Excluded `mbl_number` from the generic shipments writes in the **create**, **update**, and **no_po** branches (it is not a shipments column).
  - **Create** + **update** branches: after the shipment write, find-or-create the master bill and set `shipments.master_bill_id`. Failures are logged (warn) and non-fatal — the import never aborts on an MBL issue.
  - `origin_location` / `destination_location` flow through the existing generic key→column mechanism (create + update + CSV header) automatically.
  - `Database` type imported from `~/lib/database.types` per the repo's `no-restricted-imports` rule.
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts` — header derived from `TEMPLATE_COLUMNS` and a `dataRow({key:value})` helper builds rows by column key, so fixtures are **column-order-independent** (adding/reordering template columns no longer breaks them).

**Notes / known limits**
- Template **download** uses `generateBlankTemplateCSV` (headers only) — automatically includes the new headers; no data resolution needed. (`generateTemplateCSV`, the pre-fill variant, is unused.)
- `no_po` rows (blank PO) persist minimally and do **not** carry milestone/origin/destination/MBL values — unchanged pre-existing behaviour.
- Relabelling the header changes the required CSV header text: users must re-download the template; CSVs with the old "Shipment Number" header are rejected (accepted decision).

---

## 4. Origin/Destination Port **codes** + searchable picker (+ upload resolution)

Store the port **code** alongside the name, let users **search & select** a port (code + name), and resolve template free-text to a code.

**Reference data:** `public.locations` (`location_code`, `description`, `city_name`, `country_id`, `location_type` PORT/AIRPORT/CITY). Picker restricted to **PORT + AIRPORT**.

**DB — migration + rollback (NEW):**
- `apps/web/supabase/migrations/20260623120000_shipment_port_codes.sql` — adds nullable `shipments.origin_location_code` + `destination_location_code` (varchar(20)). No RLS change.
- `docs/migrations-rollback/20260623120000_shipment_port_codes.down.sql` — drops them.
- Applied locally + `typegen`. (Run `db push` for dev/prod.)

**Reused infra:** `searchLocations` / `getLocationByCode` (rate-cards `location-search-actions.ts`) and the `LocationSearchSelect` combobox — extended (backward-compatibly) with a `locationTypes?: string[]` prop / param so shipments can pass `['PORT','AIRPORT']`.

**Files**
- `…/shipments/_lib/server/shipment-location.ts` (NEW) — `resolveLocationByCode`, `loadLocationLookup`, `resolveLocationFromLookup` (PORT/AIRPORT only; exception-safe).
- `…/shipments/_lib/server/shipment-mutations.ts` — create/update accept `originLocationCode`/`destinationLocationCode`; `resolvePort` resolves code→canonical {code,name} and stores both (denormalized).
- `…/shipments/[shipmentId]/_lib/server/shipment-detail-actions.ts` + `…/_lib/server/shipment-actions.ts` — schemas/actions accept the codes.
- `…/[shipmentId]/_components/edit-shipment-dialog.tsx` + `…/_components/create-shipment-dialog.tsx` — free-text inputs → `LocationSearchSelect` (select-only, PORT+AIRPORT). Edit only sends a code when it actually changed (legacy free-text names aren't wiped).
- `…/[shipmentId]/_components/shipment-detail-header.tsx` — shows `Name (CODE)`; passes current codes to the edit dialog.
- `…/shipments/_lib/server/upload-actions.ts` — `confirmTemplateImport` loads the locations lookup once and resolves the template's Origin/Destination text to a code (by code/name/city); unmatched values keep the raw name with null code.
- `rate-cards/_lib/server/location-search-actions.ts` + `_components/location-search-select.tsx` — `locationTypes` array support (backward compatible).

**Behaviour / decisions:** code + name denormalized; PORT + AIRPORT; select-only in the forms; template upload resolves free-text → code (graceful fallback). Backward compatible: legacy shipments and unmatched uploads keep name-only (code null).

**Follow-up fix — MBL shown as plain text (no link):** once template uploads set `master_bill_id`, the MBL surfaced as a link to `/shipments/mbl/...`; that navigation could resolve to the bare `/shipments/mbl` path, matching `[shipmentId]="mbl"` and throwing `invalid input syntax for type uuid: "mbl"` from `getShipmentContainers`. The MBL number is now **plain `font-mono` text (no link)** — colour/size/weight inherited (purple link styling removed) — in:
- the detail header "Parent MBL" field (`shipment-detail-header.tsx`),
- the detail breadcrumb (`[shipmentId]/page.tsx`),
- the **shipments list** MBL column (`shipment-table.tsx`; also dropped the now-unused `Link` import + `accountSlug` prop usage).

**Plus a route guard:** `[shipmentId]/page.tsx` now `notFound()`s when `shipmentId` isn't a valid UUID, so any stray non-UUID (e.g. `"mbl"`) returns 404 instead of crashing — ends this class of error regardless of source. The MBL detail route (`shipments/mbl/[mblId]`) is unchanged and still reachable from the hierarchy, container detail, and milestone timeline (those still link to it).

## DB changes
- **`20260623120000_shipment_port_codes.sql`** (+ rollback) — adds `shipments.origin_location_code` / `destination_location_code`. Additive, nullable, no RLS change. Applied locally; **run `db push` on dev/prod**.
- Sections 1–3 needed **no** migration (existing columns).

---

## Verification

**Automated (run locally, passing):**
- `pnpm --filter web typecheck` → 0 errors.
- `eslint` on all changed files → 0 errors.
- `pnpm --filter web exec vitest run app/home/[account]/shipments/_lib/server/__tests__` → 36/36 passing (incl. 27 upload-actions tests).
- Filename validator sanity check: `…LOV33039[3].pdf` → blocked (`[ ]`); `report.pdf`, `file (1).pdf` → allowed; `#`, `{ }` → blocked.
- Template header renders 17 columns with the relabel + appended fields.

**Manual (to verify in the running app — `pnpm --filter web exec next dev --port 3100`):**
- [ ] Upload a document named `test[3].pdf` → clear error naming `[ ]`; rename to `test.pdf` → uploads successfully.
- [ ] Shipment detail page shows Documents directly under the Containers section.
- [ ] Download template → headers include MBL/MAWB, Origin Port, Destination Port and "Shipment Number/HBL/HAWB".
- [ ] Upload a row with MBL/MAWB + Origin/Destination → shipment created/updated, `master_bills` row find-or-created, `shipments.master_bill_id` linked (Parent MBL link shows on the detail page), origin/destination populated.
- [ ] Re-upload the same MBL → links to the same master bill (no duplicate).
- [ ] Existing date-only template upload still works unchanged.
- [ ] **Edit shipment** → Origin/Destination are searchable pickers (ports + airports); selecting one and saving shows `Name (CODE)` on the detail page.
- [ ] **Create shipment** → same searchable pickers; created shipment shows the port + code.
- [ ] **Template upload** → Origin/Destination given by code (`CNSHA`), name (`Ningbo Port`), or city (`Shenzhen`) resolve to a stored code; an unknown value (`Some Unlisted Terminal`) keeps the raw text with null code.
- [ ] Editing a **legacy** shipment (name only, no code) and saving without touching the ports does **not** wipe the existing names.

---

## Unrelated local note
Local Supabase ports were kept on `543xx` (this branch ships `643xx`); `apps/web/supabase/config.toml` and `apps/web/.env.development` are reverted locally and marked `git update-index --skip-worktree` so they aren't committed.
