# Shipment Template Sample — Scenario Coverage

File: `shipment-template-sample.csv` (17-column template, header exactly matches `TEMPLATE_COLUMNS`).

## How to use
1. Upload **as the `lovisa-corp` (Lovisa) shipper workspace** — the PO numbers below are Lovisa's seeded data.
2. Shipments → Upload template → pick this CSV → review the parse preview → confirm.
3. ⚠️ This **mutates local data** (updates shipments, creates shipments + master bills). Re-running changes behaviour for some rows (see notes).

## Rows & expected outcomes

| # | PO Number | Scenario | Expected result |
|---|-----------|----------|-----------------|
| 1 | `LOV-CN-2602` | **Update** + new MBL + ports + ISO dates (`2026-03-01`) | Existing shipment updated; `master_bills` `MBLTEST-001` **created** & linked; origin/destination set; ETD/ETA set |
| 2 | `LOV-CN-2601` | **Create** (PO exists, no shipment) + **reuse** `MBLTEST-001` | New shipment created & PO-linked; links to the **same** `MBLTEST-001` (find-or-create reuse, no duplicate) |
| 3 | `LOV-CN-2603` | **Create** + new MBL + **DD/MM/YYYY** date | New shipment; `MBLTEST-002` created; `15/02/2026` parsed to `2026-02-15` |
| 4 | `LOV-CN-2605` | **Update** + **blank MBL** + **unresolvable destination** | Shipment updated; no MBL link; origin resolves (Qingdao Port → AUFRE… code set); destination "Some Unlisted Terminal" kept as raw text with **null code** (fallback) |
| 5 | `LOV-CN-2608` | **Update** identifiers only | `shipment_number` → `HBL-AU-9001`; `MBLTEST-003` created & linked |
| 6 | `LOV-CN-2606` | **Error: ambiguous PO** (matches 2 shipments) | Row rejected with "Ambiguous PO Number" — no write, no MBL created |
| 7 | `NEWPO-9999` | **Create** brand-new PO (not in system) | New shipment created (no PO link); `MBLTEST-004` created & linked |
| 8 | _(blank)_ | **no_po** row + invalid filename-style data | Accepted as a no-PO shipment; **MBL/origin are NOT persisted for no_po rows** (by design) |
| 9 | `LOV-CN-2604` | **Create** + **invalid date** (`31/31/2026`) + valid ETA | Row processes with a **warning** on ETD; ETA `2026-05-01` applied; `MBLTEST-005` created |
| 10 | `PO-2026-1003` | **Update** + full milestone date chain + ports | Shipment updated with booking/ETD/ATD/ETA/ATA; `MBLTEST-006` created & linked |

## What this covers
- Branches: **create** (PO match / no PO match), **update**, **ambiguous error**, **no_po**.
- MBL/MAWB: **new** master bill, **reuse** across rows (no duplicate), **existing** reuse (after row 1), **blank** (no link).
- **Origin/Destination port code resolution** — the upload resolves the typed value to a `locations` row and stores both the code and the canonical name:
  - by **code** (`CNSHA`, `AUSYD`) — rows 1, 6, 8
  - by **name** (`Ningbo Port`, `Melbourne Port`, `Dalian Port`, `Guangzhou Port`, `Brisbane Port`) — rows 2, 7, 10
  - by **city** (`Shenzhen`, `Brisbane`, `Sydney`) — rows 3, 9
  - **unresolved** (`Some Unlisted Terminal`) → kept as raw text, code stays null — row 4
  - Resolution is restricted to **PORT + AIRPORT** locations (matches the picker).
- Date parsing: **ISO** (`YYYY-MM-DD`), **DD/MM/YYYY**, and **invalid** (warning path).

## Re-run note
After the first successful import, rows 2 and 7 have created shipments, so a second upload reclassifies them as **update**; row 6 stays ambiguous; MBL rows reuse the now-existing master bills.

## Separate test — document filename validation (not part of this CSV)
That fix is for **document upload** (shipment detail → Documents). To test: upload a file named `report[3].pdf` → expect a clear error naming the bad characters; rename to `report.pdf` → uploads successfully.
