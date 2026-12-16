# Evidence · the finance desk, and the customer's own account view · 23 August 2026

`docs/16` go-live criteria 3 and 4 were recorded as **built**. "Built" meant the backend was built
and proven by tests — 66 vitest and 70 pgTAP over the invoice chain, the AR register and the credit
notes — and every one of those paths was reachable only over HTTP. The accounts seat had a sign-in,
a reports view, and nowhere to work. This folder is the browser half of that claim: the same routes
those tests call, driven by a person.

Each screenshot is paired with the Postgres rows behind it in
[`rows-behind-the-screenshots.txt`](rows-behind-the-screenshots.txt), queried **from the operational
tables** rather than from the screen's own endpoints, so a reader can check the screen against the
source rather than against itself.

**How these were produced.** Clean-room database `trizel_cleanroom_174752`, built from empty in the
run whose verdict was:

```
CLEAN-ROOM VERDICT: PASS · 1184 pgTAP across 28 suites · 489 vitest · 0 failing
                           applied=562 (platform 493 + domestic 69/69)
```

The mobile, ops, portal, finance, services, commercial, documents, reports, roles, master-shipment,
fleet and customer suites had all run against it first, so these screens show the state the whole
stack left behind rather than a pristine seed. Demo API from `packages/demo-api/server.ts`; finance
harness on 5277 (`packages/ui-harness/vite.fin.config.ts`), which proxies to the demo API on **8792**
— its own port, because 8794 is TRZ-RPT's and rule 4 is one port per lane. Signed in as the demo
persona **`meena` / `invoice`** — persona `finance`, platform role `lsp_billing_specialist`. Every
screen ran as an authenticated session with RLS in force — never service-role.

**Reproduce:**

```bash
bash scripts/cleanroom-verify.sh                              # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8792 npx tsx packages/demo-api/server.ts
npx vite --config packages/ui-harness/vite.fin.config.ts      # http://localhost:5277/fin.html

# and the customer's own side of the same money (its own lane port, rule 4):
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8791 npx tsx packages/demo-api/server.ts
npx vite --config packages/ui-harness/vite.portal.config.ts   # http://localhost:5274/portal.html
```

---

## The seven screens

Screens 01-06 are the carrier's finance desk. Screen 07 is the same money seen by the customer.

| | What it shows, and what to check it against |
|---|---|
| [`01-invoices.png`](01-invoices.png) | Thirteen invoices — drafts with no number, one cancelled, individual and consolidated, IGST and CGST+SGST. The tax split is shown because an operator checks it against the paper; it is never offered as a choice. |
| [`02-invoice-detail-and-warnings.png`](02-invoice-detail-and-warnings.png) | `BLIS/INV/26-27/00001` as it will print, and **the four things it could not settle on its own**, at the top rather than swallowed. The MATHADI line is a disbursement: billed, not taxed. Total ₹9,087.32 matches `grand_total_paise = 908732`. |
| [`03-ar-register.png`](03-ar-register.png) | The submission tracker: ₹32,045.20 outstanding across 8 invoices, ageing 0-30 / 31-60 / 61-90 / 90+, and the row whose status went to **Paid** without anything setting it. |
| [`04-credit-note-full-scope.png`](04-credit-note-full-scope.png) | Raising a credit note against an issued invoice, scope **full**, with what that will do said *before* it is committed. |
| [`05-credit-note-partial-per-line-caps.png`](05-credit-note-partial-per-line-caps.png) | Scope **partial**: four line inputs, each bounded by the server's own creditable figure — the same numbers `FN008` and `FN009` enforce. |
| [`06-customer-principal-refused.png`](06-customer-principal-refused.png) | A customer principal signed in to the finance desk and refused. **This screen showed an empty invoice list before this session** — see below. |
| [`07-portal-customer-account-view.png`](07-portal-customer-account-view.png) | The customer portal's **Account** tab, signed in as `nilgiri` (DEMO-C7). `GET /portal/finance` had returned correctly since wave 5 and **no component called it**; this is that component. Five invoices, one credit note, one PO with ₹54,214.20 left. |

---

## The three claims worth checking

### 1 · PAID is computed, and this screen proves it rather than asserting it

A receipt of ₹1,220.00 was typed into the AR register and submitted. The invoice's status became
**Paid**, outstanding fell by exactly ₹1,220.00, the 90+ bucket emptied, and "past due date" went
from 3 to 2. Nothing on the screen set a status, because there is no control that can:

```
    invoice_number    | stored_act | paid_paise | grand_total_paise | computed_status
----------------------+------------+------------+-------------------+-----------------
 BLIS/INV/26-27/09005 | pending    |     122000 |            122000 | PAID
```

The recorded **act** is still `pending` — nobody submitted or couriered it. PAID is computed by
`public.provision_submission_status()` from five inputs, and `provision_entries` has no status
column at all. That is ADR-015 §4: storing PAID as a settable status is how a spreadsheet AR tracker
becomes fiction.

### 2 · An issued invoice has no Cancel button, and the screen says why

`issued → cancelled` is refused by a trigger in migration 017 (`FN006`), not merely by the service.
So the invoice screen carries no Cancel and no Edit, and instead carries the sentence explaining that
the tax has been charged and CGST Act s.34 requires a separate document — with **Raise a credit
note** beside it. A disabled button would have said "not now"; the database is saying "not ever, and
here is the instrument you want".

### 3 · The finance desk refused a customer principal — after this session

`06-customer-principal-refused.png` is a fix, not a feature. Before this session, signing in to
`/fin/invoices` as `nilgiri` (persona `customer`) returned **200 and an empty list**:

```
/fin/provision     -> 403        /rpt/reports    -> 403
/fin/credit-notes  -> 403        /fin/invoices   -> 200 {"invoices":[]}
```

and `POST /fin/invoices` walked **through** the permission check indistinguishably from the finance
seat — both sessions got `404 LrNotFoundError`, i.e. both were stopped by RLS finding no row, not by
authorisation. Nothing leaked; RLS held. What was wrong was the answer.

TRZ-FIN2 had already made this decision for the AR register and written down why, but the gate went
into `routes/fin2.ts` alone, because that was the file the lane owned. `routes/fin.ts` is the same
surface and never got it. It was reachable because `customer` genuinely holds `invoices.create` —
found by reading the grant list rather than the permission's name, which is `nerv/SESSIONS.md`
rule 16, and the sixth instance of that shape in three waves.

The assertion now lives where the claim does — over the whole staff finance surface rather than per
lane file — and probes the write path too, because the read gate and the write gate failed
independently. Rule 12: it was made to go red on purpose before being reported green.

### 4 · The customer sees its own money, and only the sell side

Screen 07 shows a partial payment the client's own §15.1 table could not have expressed —
`BLIS/INV/26-27/09009`, ₹417.92 received against ₹1,044.80 — because ADR-015 §4 made receipts rows
rather than a single `payment_date` column. `BLIS/INV/26-27/09010` reads **Settled** at ₹0.00 paid,
because it was credited in full.

The confidentiality claim was checked against the payload rather than the rendering: every key in
`GET /portal/finance` scanned for cost / buy / vendor / margin / profit returns **none of 60**. They
are not filtered out at the handler — those columns do not exist in the three `portal_*` tables, so
`pgTAP ST-01c` fails on the day a `_paise` column is added to the wrong one. Revenue minus cost is
still not derivable by a customer.

The PO balance on that screen is the same sum the carrier's own register shows, read from the
append-only drawdown ledger rather than restated — one sum, three readers.

---

## What this folder does NOT show

- **The supplier identity is invented.** Every screen carries the red placeholder banner, and the
  GSTIN `33AAACB0000B1Z9`, PAN and CIN on the rendered invoice are not Broekman's. Nothing printed
  from this desk is a valid tax invoice. Swap point: `docs/14` ASM-11.
- **No IRN.** Every invoice reads *IRN pending GSP*. No GSP is integrated (ASM-08); the payload is
  built and ready and nothing has been registered with the IRP.
- **The place-of-supply conflict is unresolved and visible.** Warning 2 on screen 02 is one of the
  three decisions `docs/08` records as owed by the founder: `docs/01 §13.1` routes the place of
  supply to the destination state, IGST Act s.12(8)(a) sends it to the registered recipient's own
  state, and the seeded data disagrees with itself. The screen shows the conflict rather than
  quietly picking a side.
- **Raising an invoice is driven by identifiers, not pickers.** The raise form takes a house record
  id or a customer relationship id, because this is a harness over the real routes and no customer
  or LR picker exists on this surface yet. The screen it becomes in `apps/web` needs those.
- **No stored-document view.** Rendering and storing the tax invoice PDF is TRZ-DOC's route
  (`/doc/...`), and this desk does not yet call it.
