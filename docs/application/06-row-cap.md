# The 1,000-row cap: paging list queries

**Last reviewed:** 2026-11-24 (TRZ-524: the rate-card carrier lists read every carrier, only the columns the pickers show, up to `CARRIER_LIST_MAX_ROWS`; TRZ-523: the LSP invoice list pages and reads every invoice the LSP user may see; TRZ-522: the shipper invoice list pages; it was wrongly listed as already bounded; before that 2026-11-18 TRZ-359: the paging helper, the first ten queries, and the inventory of the rest)

PostgREST returns at most `max_rows` rows per request (1,000, `apps/web/supabase/config.toml`) and **says nothing
when it does**. A Supabase query with no paging therefore stops quietly at row 1,000:

- a list is short,
- a total or count computed from it in JavaScript is wrong,
- an export is missing rows,
- a batch that "updates every row" skips the ones after row 1,000.

The 2 November backend review found this in list queries across shipments, invoices, rate cards, tasks and usage.
TRZ-359 fixed the first ten (section 2). Section 3 lists what remains, with a proposed order.

## 1 · The rule

A query that can match more than 1,000 rows for one account does one of three things:

1. **It pages for the screen.** `.range(from, to)` with a `count: 'exact'` total, as the shipment list's fast path
   and `getPurchaseOrderList` do. The screen only ever needs one page.
2. **It counts in the database.** `select('id', { count: 'exact', head: true })` with the filters, as
   `getTaskSummary` and the shipment `total_active` tile do. No row reaches the server, so no cap applies.
3. **It reads every row with `fetchAllRows`.** Use this when the code genuinely needs every row: a computed value
   the database does not hold, a sort or filter on a computed tier, an export, or a batch.
   - The helper is in `apps/web/lib/server/fetch-all-rows.ts`.
   - It pages by keyset: `id > cursor order by id limit 1000`. The rate comparison's `comparison-fetch.ts` explains
     why keyset is used rather than OFFSET.
   - It stops at a ceiling (`maxRows`, 100,000 by default) and returns `truncated: true` when it does.
   - `fetchAllRowsByIds` does the same for an `.in(column, ids)` filter, in URL-sized chunks of 150 ids.
   - `compareNullable` restores an order the database used to give, since rows come back in `id` order.

**Show when a list is cut.** When `truncated` comes back true:

- **A screen** says so with `ListCutNotice` (`apps/web/components/list-cut-notice.tsx`).
- **A server action's export** returns `truncated` and `rowCount`, and the menu warns the user.
- **A route's export** sets the `X-Export-Truncated` header.
- **A total** is a lower bound and says so. It is never silently final.
- **A batch** refuses to run on part of its rows (`batchRecalculateAccountRisk`).

**Testing.** `apps/web/lib/server/__tests__/capped-supabase.ts` is an in-memory client that cuts every response at
1,000 rows, as PostgREST does. A test puts more than 1,000 rows behind it and asserts the complete answer.

## 2 · Fixed in TRZ-359

Each query is proved by `apps/web/lib/server/__tests__/row-cap-queries.test.ts` with 1,100 to 2,000 rows.
Against the code before TRZ-359, 12 of its 14 cases fail.

| # | Query | Before | Now |
|---|---|---|---|
| 1 | Shipment KPI tiles, `getShipmentKpis` (`shipments/_lib/server/shipment-queries.ts`) | at-risk, delayed and on-time % counted from the first 1,000 shipments | `fetchAllRows` |
| 2 | Shipment list: At Risk and Delayed tabs, and the at-risk sort (`getShipmentListData`, in-memory path) | total, filter and pages over the first 1,000; pick-name and MBL lookups keyed by every id | `fetchAllRows`, re-sorted; lookups for the shown page only; `truncated` shown on the list |
| 3 | Shipment export, `exportShipmentsAction` (`export-actions.ts`), and its MBL lookup | file cut at 1,000 rows | `fetchAllRows` up to 50,000 rows; `fetchAllRowsByIds` for MBLs; the menu warns when cut |
| 4 | Risk scoring, `batchRecalculateAccountRisk` (`risk-engine.ts`) | shipments after row 1,000 kept stale target dates | `fetchAllRows`; refuses rather than doing part |
| 5 | Rate-card list lane filter, vendor view (`rate-card-vendor-actions.ts`) | cards behind lane pairs past row 1,000 dropped | `findRateCardIdsByLaneFilters` (`rate-card-lane-filter.ts`) |
| 6 | Partner rate-card list and its carrier and service filters (`rate-card-partner-actions.ts`) | same, plus a repeated `.in('id', ...)` that could overflow the URL | shared lane filter, distinct ids, `fetchAllRowsByIds`; the list itself is read with `fetchAllRows` |
| 7 | Rate-card filter dropdowns (`get-lane-pair-filter-options.ts`) | origins, ports and container types after row 1,000 missing | `fetchAllRows` |
| 8 | LSP invoice list and its task totals, `getLspInvoices` (`invoices/_lib/server/lsp-invoices.loader.ts`) | list and summary over the first 1,000 invoices | `fetchAllRows`; `truncated` shown on the dashboard |
| 9 | Task dashboard list and counts, `loadTaskDashboardData`, and the pending-tasks card, `getTaskSummary` (`tasks/_lib/server/tasks.loader.ts`) | list and counts over the first 1,000; the card read every invoice id into one `.in(...)` | list with `fetchAllRows` (ceiling 20,000) and `truncated` shown; card counted in the database. The shipper list's invoice embed is now `!inner`, so another account's task is no longer kept with a null invoice |
| 10 | Token-usage totals and export (`api/token-usage/[accountId]/route.ts`, `.../export/route.ts`) | totals and export over the first 1,000 usage rows | `fetchAllRows`; `truncated` in the totals response; `X-Export-Truncated` on the export |

**Added by TRZ-522:** the shipper "All Invoices" list (`getInvoiceListPage`, `invoices/_lib/server/invoice-queries.ts`).
It was the dashboard's `.limit(10)` preview, so it was bounded, but at ten: the list never showed more than ten
invoices, and the count said "of 10". It now pages with `.range` and a `count: 'exact'` total (rule 1). Proved by
`invoices/_lib/server/__tests__/invoice-list-page.test.ts` with 1,234 invoices.

**Extended by TRZ-523:** the LSP invoice list (row 8, `getLspInvoices`). Row 8 paged the invoices with tasks, but
the invoices of the LSP's shippers were still read `.limit(50)` newest first, and the merged list was cut to its first
50 with no way to ask for another page. Both reads now use `fetchAllRows`; the merged, sorted list is returned 25 to a
page with its full length as the total. It is merged from two reads and ordered by open-task count, so it is paged
after the sort, not with `.range`. Proved by `invoices/_lib/server/__tests__/lsp-invoice-list-page.test.ts` with
1,300 invoices. The same change fixed two older faults that stopped the read before any cap mattered: the tasks
read put `invoice_comments.` inside a top-level `or`, which PostgREST refuses ("failed to parse logic tree"; it now
passes `{ referencedTable: 'invoice_comments' }`, and `capped-supabase` refuses the old form as PostgREST does), and both
reads selected `currency_code` and `carrier_name`, which are not columns of `invoices` (they come through
`currencies` and `carriers`).

**Added by TRZ-524:** the rate-card carrier lists, `getCarriers` (form picker) and `getCarriersForFilter` (list
filters), in `rate-cards/_lib/server/rate-card-actions.ts`. They were bounded, but at a fixed `.limit(50)`, so carrier
51 onwards could not be chosen; they now read every carrier with `fetchAllRows` (rule 3). The location picker already
paged with `.range` and an exact count (`searchLocations`); the unused `getLocations` (`.limit(100)`) is removed. Proved
by `rate-cards/_lib/server/__tests__/picker-full-lists.test.ts` with 1,300 carriers. After the code-owner review the
two lists read only `id, carrier_name, carrier_code, description`, and carry an explicit ceiling,
`CARRIER_LIST_MAX_ROWS` (5,000), far above the carriers any tenant has. Reaching it is **logged, not shown**: the
pickers have no `ListCutNotice`, so a cut list is a server warning (`carrier list cut at N rows`). If the carrier table
grows past low thousands, a server-side search with `.range`, as `searchLocations` does, is the better fit.

## 3 · Remaining unbounded queries, in the proposed order

These were found by the same review pass: every `.from(...).select(...)` and `.rpc(...)` chain in `apps/web` and
`packages` with no `.range`, `.limit`, `.single`, `.maybeSingle` or `head: true`, read by hand on the growing tables.
Paths are under `apps/web/app/home/[account]/` unless they start with `apps/`, `packages/` or `api/`.

The order is by harm: wrong money or validation first, then wrong counts and partial writes, then list screens with
no paging, then code with no caller.

### A · Wrong money, wrong validation or a partial copy

1. **Invoice validation lanes and charges**
   - Where: `packages/features/team-accounts/src/server/services/rate-validation.service.ts` lines 261, 286, 2421,
     2439 and 2455.
   - Problem: a lane or charge after row 1,000 is missing, and the invoice shows a false discrepancy. The
     `.in(500 lane ids)` reads hold ~16 charges per lane.
   - Fix: `fetchAllRowsByIds` with the 40-id charge chunk (`CHARGES_ID_CHUNK_SIZE`).
2. **Rate-card detail and every rate-card export**
   - Where: `getRateCardById` (`rate-cards/_lib/server/rate-card-actions.ts` lines 888 and 922). It feeds the CSV,
     XLSX and PDF exports and `api/rate-cards/export`.
   - Problem: 200 lanes × ~16 charges per chunk is cut at 1,000.
3. **Base-currency recompute**
   - Where: `rate-card-actions.ts` lines 2775 and 2786.
   - Problem: charges after row 1,000 are never updated.
4. **Assigning a rate card to customers**
   - Where: `rate-cards/_lib/server/lsp-rate-card-actions.ts` lines 322, 650, 667 and 766.
   - Problem: the copied card silently drops lanes.
5. **Purchase-order vendor options, assignment status and cost totals**
   - Where:
     - `purchase-orders/_lib/server/po-assignable-vendors.ts` lines 46, 58, 87 and 113
     - `po-assignment-queries.ts` lines 215 and 308 (whose comment says "under 1000-row cap", which 200 lanes ×
       their charges is not)
     - `assigned-pos/_lib/server/assigned-po-queries.ts` line 143
   - Problem: a PO can show as unassigned and be assigned twice.
6. **Partner revenue and invoice totals**
   - Where: `partners/[id]/_components/partner-metrics.tsx` lines 64 and 75.
   - Problem: the totals are summed in JavaScript.
7. **Admin per-provider token totals**
   - Where: `apps/web/app/admin/accounts/[id]/usage/page.tsx` line 268.
   - Problem: the total is summed from `.limit(100)` rows, so it is wrong even though the read is bounded.

### B · Wrong counts, or a write that leaves rows behind

8. **Rate-card stats**
   - Where: `getRateCardStats` (`rate-card-actions.ts` line 440).
   - Problem: total, active, pending and expired are counted in JavaScript. Count in the database.
9. **Shipment hierarchy page**
   - Where: `shipments/_lib/server/hierarchy-queries.ts` lines 62, 68, 74 and 107.
   - Problem: the whole tree and the container counts are read in one request each, with `.in(all ids)`.
10. **Dashboard "recent activity"**
    - Where: `_lib/server/dashboard-queries.ts` lines 49 and 65.
    - Problem: it reads every invoice id, then the audit trail for the first 1,000.
11. **Rate-card update, delete and re-copy**
    - Where: `rate-card-actions.ts` lines 1723, 1735 and 1958; `lsp-rate-card-actions.ts` line 1080;
      `rate-card-versioning-actions.ts` line 241.
    - Problem: lanes after row 1,000 are not removed, so orphans are left.
12. **Shipment upload de-duplication**
    - Where: `shipments/_lib/server/shipment-upload-core.ts` lines 717, 772 and 830;
      `target-delivery-date-upload.ts` line 263.
    - Problem: an upload with more than 1,000 distinct keys inserts duplicates.

### C · List screens and routes with no paging

13. **Shipment lists without paging**
    - Where: the MBL list (`mbl-queries.ts` lines 252 and 258), the LSP HBL picker (`lsp-entity-queries.ts`
      line 43) and the unmatched-POs page (`shipments/unmatched-pos/page.tsx` line 29).
14. **Rate-card lists**
    - Where: the vendor-view rate-card list (`rate-card-vendor-actions.ts` lines 825 and 1010) and the accessible-card
      id reads that feed the paged comparison (`rate-comparison-filters.ts`, `rate-card-comparison.ts`,
      `rate-card-comparison-all-lanes.ts`).
15. **Invoice, email and assigned-PO lists**
    - Where: `api/invoices/route.ts` line 30, `partners/[id]/_components/partner-invoices.tsx` line 60,
      `api/incoming-emails/route.ts` line 30, and `assigned-pos/_lib/server/assigned-po-queries.ts` line 94.
16. **Charge lists and template impact**
    - Where:
      - `api/rate-cards/[id]/charges/route.ts` line 29
      - `api/rate-cards/[id]/upgrade-template/route.ts` lines 88 and 108
      - `charge-templates/_lib/server/rate-card-impact.service.ts` line 40
      - `my-rate-cards/_lib/server/my-rate-cards-actions.ts` line 52 (feeds the bulk export)
17. **Admin and customer usage screens**
    - Where:
      - `packages/features/admin/src/lib/server/services/admin-dashboard.service.ts` line 103
      - `apps/web/app/admin/usage/_components/usage-overview-client.tsx` line 126
      - `real-time-usage-monitor.tsx` line 32 (`.limit(100)` totals)
      - the usage charts grouped in JavaScript
      - `customers/_components/customers-list-view.tsx` line 47

### D · No caller found today (latent)

18. Code with no caller:
    - `getLspOpenTaskCount` (`lsp-invoices.loader.ts` line 336)
    - the older `get{Origins,Destinations,Ports,ContainerTypes}ForFilter` (`rate-card-actions.ts` lines 178 to 273)
    - `rate-cards/_lib/server/billing-calculations.ts`
    - `invoices/_lib/utils/data-migration.ts` line 307
    - `rate-validation-enhanced.service.ts` line 117

    Delete each, or fix it when it gains a caller.
19. **Cron jobs across all accounts**
    - Where: the rate-card expiry notifications (lines 53 and 60) and the auto-reject of expired rate cards (line 28).
    - Problem: bounded today by the number of cards expiring on one day.

**Already bounded, no action needed:**

- the shipment list fast path
- the PO list
- token-usage details and history (`.range`)
- the main rate-card list `getRateCards`
- the shipper invoice list (paged since TRZ-522; before that it was bounded at ten rows, which was the bug, not a fix)
- notifications
- the per-invoice and per-shipment reads (line items, comments, audit trail, ETA history, documents)
- the reference tables
- the set-returning RPCs that aggregate on the server

**Later:** fold `comparison-fetch.ts` into `fetch-all-rows.ts`, so there is one paging helper, not two.
