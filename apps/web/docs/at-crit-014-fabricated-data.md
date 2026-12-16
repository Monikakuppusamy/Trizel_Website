# AT-CRIT-014 · the dashboard fabricated data, and six places like it

**23 August 2026 · TRZ-HYG lane · `apps/web`**

## The defect

`app/home/[account]/_lib/server/dashboard-queries.ts` caught a Supabase error
and returned three hand-written rows:

```
Invoice Received      INV-2024-001   COSCO Shipping   30 minutes ago   Invoice Processor
Validation Completed  INV-2024-001   COSCO Shipping   45 minutes ago   System
Discrepancy Found     INV-2024-002   Maersk Line      60 minutes ago   System
```

They rendered in the operator's Recent Activity card under the heading
"Real-time updates on invoice processing". Nothing on the screen, in the logs
an operator sees, or in the shape of the data said the query had failed. The
first readiness audit called this a data-integrity smell. It is worse than a
smell: an LSP making a dispatch decision off that card is reading fiction, and
the way this defect is normally discovered is that a customer finds it.

## The fix is a type, not a better catch block

`apps/web/lib/query-result.ts`:

```ts
export type QueryResult<T> = { ok: true; data: T } | { ok: false; error: string };
```

A reader that returns `T[]` makes "fabricate on failure" a one-line mistake. A
reader that returns `QueryResult<T[]>` makes it a type error: on the failure
branch there is no `data` field to put rows into.

Three states, three different things on screen, none of them confusable:

| State | What the operator sees |
|---|---|
| `{ ok: false, error }` | a red panel naming what could not be loaded, plus a Retry that re-runs the server component |
| `{ ok: true, data: [] }` | "No recent activity" |
| `{ ok: true, data: [...] }` | the rows |

The failure message is operator-facing ("Could not load recent invoice
activity."). The driver error is logged server-side and never rendered, so a
customer does not read `permission denied for table invoices`.

## Every instance found, not just the named one

| # | File | Shape | Now |
|---|---|---|---|
| 1 | `_lib/server/dashboard-queries.ts` | query error returned 3 invented rows | `QueryResult`; error panel + retry |
| 2 | `invoices/_lib/server/invoice-actions.ts` `getInvoiceComments` | query error returned 2 invented comments, one asserting **"Rate discrepancy found on Ocean Freight charge. Expected $2,450.00 but invoiced $2,650.00."** under the real invoice number | `QueryResult`; the server component renders an error card in place of the panel |
| 3 | `invoices/[id]/_components/invoice-audit-trail-client.tsx` | an **empty** audit trail was replaced by 4 invented entries dated 15 April 2023, attributed to `system@trizel.ai` and a "John Doe" | empty renders as empty |
| 4 | `_components/global-operations-map.tsx` | each port popup printed `Active Routes: Math.random()*50+20` and `Monthly Volume: Math.random()*500+100 TEU` | figures removed; the popup says volumes are not measured |
| 5 | `_components/platform-dashboard.tsx` | captioned that fixed 8-port reference map "Active operations across regions" | "Reference port map" |
| 6 | `customers/[id]/_components/customer-activity-tab.tsx` | set 2 invented timeline rows unconditionally, behind a `TODO: Implement actual activity tracking` | empty state that says tracking is not implemented |
| 7 | `partners/[id]/_components/partner-metrics.tsx` | `revenueGrowth = 12.5`, `invoiceGrowth = 8.3`, hardcoded and rendered as trend badges beside real revenue; and its `catch` only cleared the spinner, so a failed read showed what an empty account shows | growth is `number \| null`, the badge is not drawn when null, and a failed read renders its own error |
| 8 | `_components/dashboard-demo.tsx`, `_components/dashboard-demo-charts.tsx` | 1,047 lines of Makerkit demo charts fed by `Math.random()`, sitting in the live dashboard component directory | **deleted.** Imported by nothing in `apps/`, `packages/` or `tooling/` |

### Deliberately not changed

The other 12 `Math.random()` call sites in `apps/web` generate identifiers and
React keys (upload filenames, rate-card ids, template codes, vendor codes).
Randomness is the point there and none of it is presented as a measurement.

## Proof · the tests were made to fail on purpose first

12 tests in two files:

- `app/home/[account]/_lib/server/__tests__/dashboard-queries.test.ts` (8)
- `app/home/[account]/invoices/_lib/server/__tests__/invoice-comments-no-fabrication.test.ts` (4)

They do not assert "errors are handled". They assert the property that was
broken: **when the query fails, nothing that looks like data comes back.**
Every string the deleted fallbacks invented is asserted absent by name, so
restoring a fallback fails these files rather than passing them.

A verification that has never failed is a decoration (SESSIONS.md rule 12), so
both fallbacks were restored verbatim and the runs recorded:

| Run | Result |
|---|---|
| `dashboard-queries`, fix in place | **8 passed / 8** |
| `dashboard-queries`, old fallback + invented "System User" actor restored | **2 failed / 6 passed**<br>`expected '{"ok":true,"data":[{"id":"1",...' not to contain 'INV-2024-001'`<br>`expected { email: 'user@example.com', ... } to be null` |
| `invoice comments`, fix in place | **4 passed / 4** |
| `invoice comments`, old fallback restored | **2 failed / 2 passed**<br>`not to contain 'Rate discrepancy found on Ocean Freight charge'` |

In the first red run the assertion that fired was `expect(result.ok).toBe(false)`,
which names the wrong thing: it says "true is not false" rather than "COSCO
Shipping came back". The fabrication check was therefore moved **before** the
`ok` check in that test, and the run repeated, so the failure message names the
invented invoice number. That is the message the next engineer will read.

## The audit-trail case is the one to remember

Instances 1, 2 and 7 turn a **failure** into data. Instance 3 turns an
**absence** into data, and it is the worst of them: an audit trail that invents
entries is not a degraded audit trail, it is evidence of things that did not
happen, on the screen a dispute would be argued from.

## Reproduce

```bash
cd apps/web
NODE_OPTIONS=--max-old-space-size=2048 ./node_modules/.bin/vitest run \
  "app/home/[account]/_lib/server/__tests__/dashboard-queries.test.ts" \
  "app/home/[account]/invoices/_lib/server/__tests__/invoice-comments-no-fabrication.test.ts"
```
