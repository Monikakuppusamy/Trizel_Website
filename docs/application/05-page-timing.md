# Page timing · the Lovisa pages from Australia (TRZ-326)

**Task TRZ-326, issue #375 · accountable: Monika · reviewed by: Senthil (L3)**
**Last reviewed:** 2026-11-07 (prepared: page list, timing script, dry run; not yet measured from Australia)

Lovisa's users are in Australia, and Lovisa is hosted in a Sydney deployment of the same code (CR-47,
3 Nov 2026). This task measures how long Lovisa's main pages take to load from Australia, in Stage 3 and
again in Stage 4, and fixes or accepts any page slower than the budget Sai sets **before** measuring.
Where a page is slow because the browser talks to the database many times, those calls move behind the
server.

> **Done when:** measured times for the agreed pages are recorded; any page slower than the budget Sai sets
> before the measurement is fixed or accepted by Sai.

---

## 1 · What is ready, and what waits

| | Status |
|---|---|
| Page list (the issue's first step) | **Proposed** in section 2, to agree with Sai |
| Timing script | **Ready**: `apps/e2e/perf/` (section 3). Read-only, runs against any deployment |
| Dry run | **Done locally** (section 5) to prove the script works. Not a measurement: a local dev server in India says nothing about Sydney |
| The Sydney deployment | **Waits on TRZ-333** (Sai). No environment holding Lovisa data exists until access and consent are settled (CR-47, CR-63) |
| The budget | **Waits on Sai**: it must be set before measuring (section 4, D1) |
| Where the browser runs | **Waits on a decision** (section 4, D2) |

---

## 2 · The pages (proposed)

The shipper's daily pages, the detail pages behind them, and the two heavy views. In
`apps/e2e/perf/pages.ts`; add or remove rows there.

| # | Page | Path |
|---|---|---|
| 1 | Dashboard | `/home/{slug}` |
| 2 | Purchase orders | `/home/{slug}/purchase-orders` |
| 3 | Purchase order detail | the first PO on the list |
| 4 | Shipments | `/home/{slug}/shipments` |
| 5 | Shipment detail | the first shipment on the list |
| 6 | Unmatched POs | `/home/{slug}/shipments/unmatched-pos` |
| 7 | Rate cards | `/home/{slug}/rate-cards` |
| 8 | Rate card comparison | `/home/{slug}/rate-cards/compare` (known to slow down with 4+ large cards, `docs/business/02-rate-cards.md` §6) |
| 9 | Invoices | `/home/{slug}/invoices` |
| 10 | Invoice detail | the first invoice on the list |
| 11 | Vendors | `/home/{slug}/vendors` |

---

## 3 · How it is measured

`pnpm --filter web-e2e perf` (`apps/e2e/playwright.perf.config.ts`, `apps/e2e/perf/page-timing.spec.ts`).
It signs in once through the real form, then for each page does one warm-up load and `PERF_RUNS` timed
full loads (default 5). It **only reads**: it opens pages and never clicks anything that writes.

For each page it records the **median** and the **p90** of:

| Measure | What it means |
|---|---|
| TTFB | Time to the first byte of the page: the server's own work, including its database calls |
| LCP | Largest contentful paint: when the main content appears |
| Settled | From the start of the load to the last network activity: when the page has finished loading its data. **The budget is compared with this.** See the note below on how it is measured |
| Browser → database calls | Requests the browser sends straight to Supabase. Each one is a round trip from the user's machine; this is the "chatty" number the issue asks about |
| Server actions | Next.js server action calls during the load |

**How "settled" is measured.** The script notes the time before `page.goto`, listens to the page's `request`,
`response`, `requestfinished` and `requestfailed` events, and takes the latest of those event times, minus
the start. It does not use the moment Playwright's `networkidle` wait returns, because that wait only ends
after a 500 ms quiet window, and the window would be added to every sample. Event times are read in the
test process, so they trail the browser's own clock by a few milliseconds. Realtime (WebSocket) traffic is
not counted. The dry run in section 5 was taken with the earlier method (it includes the 500 ms window), so
its settled column reads about 500 ms high and is not comparable with new runs.

To open a detail page the script clicks the PO-number cell (or the shipment's first cell) of the first data
row, never the middle of the row, which can hold the assignment controls. If the list has rows but that click
does not reach a detail page, the run fails with a message instead of skipping the page.

`PERF_RUNS` must be a positive whole number; anything else stops the run with an error.

Results go to `apps/e2e/perf-results/` (ignored by git) as JSON and as a Markdown table to paste into
the issue. The settings, all as environment variables, are listed at the top of `page-timing.spec.ts`.
The password is passed in the environment and is never committed.

**Requirements for the measurement user:** a Lovisa user who can open every page above, **without MFA**
(the script cannot answer a second factor), with real-sized data behind it, since an empty list measures
nothing.

---

## 4 · Decisions needed before measuring

| # | Decision | Who | Why it matters |
|---|---|---|---|
| D1 | **The budget.** Proposed: median *settled* time under **3 s** for list pages and **2 s** for detail pages, p90 under 5 s. One number for all pages is also fine | Sai | The "Done when" needs it fixed before the first measurement |
| D2 | **Where the browser runs.** A machine in Australia: a Lovisa or Malvin colleague's laptop, or a small cloud machine in Sydney (for example AWS `ap-southeast-2`). Record the network type (office, home broadband, mobile) | Sai | "From Australia" is the point of the task; a run from India measures the wrong path |
| D3 | **The page list** in section 2 | Sai, with Lovisa's main users | The issue's first step |
| D4 | **Which data.** Pages must hold Lovisa-sized data. Real Lovisa data only in the Sydney environment and only with recorded consent (CR-63); otherwise a synthetic set of the same size | Sai | An empty page loads fast and proves nothing |
| D5 | **The measurement user**, without MFA, with read access to every page | Sai / whoever administers Sydney | The script signs in with it |

---

## 5 · Dry run (7 Nov 2026) · proves the script, measures nothing

Run against a **local dev server in India** as the seeded local Lovisa owner, 2 timed loads per page. These
numbers say the script works; they say **nothing** about Sydney, where the browser, the app and the
database are in other places and the build is a production one.

| Page | Median TTFB | Median LCP | Median settled | Browser → database calls | Server actions |
|---|---:|---:|---:|---:|---:|
| Dashboard | 142 ms | 612 ms | 1222 ms | 2 | 0 |
| Purchase orders | 141 ms | 648 ms | 1156 ms | 2 | 0 |
| Shipments | 129 ms | 700 ms | 1202 ms | 2 | 0 |
| Unmatched POs | 137 ms | 560 ms | 1073 ms | 2 | 0 |
| Rate cards | 153 ms | 966 ms | 1366 ms | 2 | 0 |
| Rate card comparison | 129 ms | 898 ms | 1599 ms | 2 | 4 |
| Invoices | 161 ms | 1166 ms | 1193 ms | 2 | 1 |
| Vendors | 130 ms | 586 ms | 1177 ms | 2 | 0 |

What it shows, and what it does not:

- **Every page is empty locally.** The local Lovisa account (`lovisa-corp`) holds no POs, shipments or
  invoices, so the three detail pages were skipped and the list pages loaded no rows. Real-sized data is
  decision D4.
- **The detail-page step is not yet exercised against rows.** The invoice list renders links; the PO and
  shipment tables open a row by click, so the script clicks the first row's identifier cell when no link matches. Both
  paths are in the code; neither could be run here without data.
- **2 browser → database calls on every page**, the same on every page with empty data, so most likely
  the app's own session and workspace checks rather than the page's data (not traced call by call). Pages
  with data will show their real count.
- **The comparison page makes 4 server actions** while it loads, and the invoice list 1: worth watching
  from Australia, since each is a round trip.

---

## 6 · Likely candidates if a page is slow

From reading the code (not measured). Client components that call the database from the browser on the
pages above:

| Page | Component (under `apps/web/app/home/[account]/`) | Direct calls in the file |
|---|---|---|
| Rate cards | `rate-cards/_components/manage-approvers-dialog.tsx` | 3 (when the dialog opens) |
| Rate cards | `rate-cards/_components/rate-card-version-history.tsx` | 2 |
| Rate cards | `rate-cards/_lib/hooks/use-rate-card-permission.ts` | 1 |
| Invoices | `invoices/_lib/hooks/use-invoice-realtime.ts` | 5, plus a realtime subscription |
| Invoices | `invoices/_lib/hooks/use-bulk-validation-progress.ts` | 2 |
| Invoices | `invoices/_components/invoice-upload-section.tsx` | 2 |

24 client components in `apps/web/app` call Supabase from the browser in all. The fix the issue names is
to move such calls behind the server (a server component, a server action or a route handler), so the
browser makes one trip instead of several. The measurement decides which ones are worth it; nothing is
changed before it.

---

## 7 · Running it

```bash
PERF_BASE_URL=https://<sydney deployment> \
PERF_SUPABASE_URL=https://<sydney supabase project> \
PERF_EMAIL=<measurement user> PERF_PASSWORD=<its password> \
PERF_ACCOUNT_SLUG=<lovisa slug> PERF_LABEL=stage3-sydney PERF_FROM="<machine, city, network>" \
PERF_BUDGET_MS=<Sai's budget> \
pnpm --filter web-e2e perf
```

Add `PERF_BROWSER_CHANNEL=chrome` to use the machine's installed Chrome instead of Playwright's own
browser. Paste the Markdown table it prints into issue #375, run again in Stage 4, and compare.
