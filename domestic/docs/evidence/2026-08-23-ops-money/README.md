# Evidence · the ops desk can see money · 23 August 2026

> ## ⚠ THIS FOLDER IS INCOMPLETE. Read this before anything below it.
>
> The Engine's Postgres went unreachable part-way through this lane and did not return, so the
> lane could not finish its own verification. What that does and does not invalidate, stated
> exactly:
>
> | | |
> |---|---|
> | **`bash domestic/scripts/cleanroom-verify.sh`** | **NOT RUN.** The bar of **1184 pgTAP / 757 vitest is UNMEASURED by this lane.** Nothing here should be read as saying the merged tree is green. |
> | **The COM suites re-run after this change** (`rateCardService`, `comRoutes`, `buySideConfidentiality`, `rateResolver`) | **NOT RUN.** They are the suites most likely to be affected by the `grossProfit()` guard, and nobody has run them since it landed. |
> | `opsMoneyPanel.integration.test.ts` · 9/9 + four mutants | **RUN**, on `trizel_money_203502`, before the drop. |
> | The five screenshots and `rows-behind-the-figures.txt` | **RUN**, against that same database, before the drop. They are real captures, not mockups. |
> | `tsc`, `vite build`, the pure unit suites, the static gate check | **RUN**, and re-run after the drop — none of them needs a database. See [`without-a-database.txt`](without-a-database.txt). |
>
> **Why, measured rather than inferred:** `tailscale status` reports `100.89.22.3 scarlet-engine …
> offline, last seen 38m ago, tx 4056 rx 0` — the node itself is down, transmitting and receiving
> nothing. Ping 100% loss, SSH timed out. Separately, this Mac moved onto an iPhone hotspot
> (`172.20.10.6`, no `192.168.1.1` in its ARP table), so there is no LAN path either. The same
> fault took all four wave-10 lanes within minutes of each other.
>
> **Falling back to the Mac's local Postgres was refused, deliberately.** Swap was 6,318 MB of
> 7,168 MB with sibling lanes running, which is the rule-15 failure that cost wave 8 a full re-run;
> and wave 10 exists specifically because the Mac's homebrew Postgres is more permissive than the
> Supabase image, so a green run there would not mean what a green run on the Engine means.
>
> **Re-run the clean-room and the COM suites when the Engine returns.** Until then this folder is
> evidence that the panel works and that the refusal is enforced — not evidence that the tree is
> green.


TRZ-MONEY (wave 10), `AT-FIN-023` (the money panel) and `AT-DECA-004` (the charge-lines panel with
rate provenance). Before this lane, `domestic/packages/ui-harness/src/ops/LrDetail.tsx` carried
**zero** references to a charge line, a cost line or gross profit across its 337 lines: the desk
could move a shipment through twelve states and never learn what it earned.

The data existed and was tested. What did not exist was a way to reach it — **no vite config
proxied `^/com/`** — and, once reached, a way to answer honestly a seat that may not see cost.

Each screenshot is paired with the Postgres rows behind it in
[`rows-behind-the-figures.txt`](rows-behind-the-figures.txt).

**How these were produced.** Working database `trizel_money_203502` on the **Engine**
(`192.168.1.5:55432`, container `trizel-pg` — wave 10 moved the database off the Mac), built from
empty by the lane's own build script: Supabase shim → 564 migrations (495 platform + 69 domestic,
0 unexpected failures) → grant bridge → makerkit helpers → `scripts/seed-demo.sql`. Demo API on
**port 8806**, ops harness on **port 5283** (`vite.ops.config.ts` hardcodes 5273 and three lanes
render ops screens this wave, so the port was chosen after checking what was free and is passed as
`--port 5283 --strictPort`). Every screen ran as an authenticated session with RLS in force — never
service-role.

**Reproduce:**

```bash
export PGHOST=192.168.1.5 PGPORT=55432 PGUSER=supabase_admin PGPASSWORD="$TRIZEL_PG_PASSWORD"   # ask the founder; never commit the value
bash domestic/scripts/cleanroom-verify.sh                        # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8806 npx tsx packages/demo-api/server.ts
BROWSER=none TRIZEL_OPS_API=http://127.0.0.1:8806 \
  npx vite --config packages/ui-harness/vite.ops.config.ts --port 5283 --strictPort
# http://localhost:5283/ops.html  →  sign in  →  open any LR  →  "What this shipment is worth"
```

**Seats:** `priya/ops` (the operations desk, `lsp_operations_manager`) · `ravi/pickup` (a driver
handset, `lsp_driver`).

> Two notes so neither reads as a defect. These were taken from a **dedicated headless chromium**,
> not the shared Playwright MCP browser (`nerv/SESSIONS.md` rule 15 — wave 8 lost captures to
> another lane flipping the active tab). And the console shows one `404` on `/favicon.ico`: the
> harness has never carried one, on any screen, and it predates this lane.

---

## The authorisation question, answered rather than assumed

`GET /ops/lrs/:id` — the LR detail — carries **no permission gate at all**. Every seat that can
sign in reaches it, and RLS alone decides what comes back. Measured on the database above, through
`makerkit.authenticate_as` (one session per seat, so `auth.uid()` is real):

| seat | platform role | dom084 cost gate | dom064 sell gate | charge rows | cost rows |
|---|---|---|---|---|---|
| `priya`, `ops` | `lsp_operations_manager` | ✓ | ✓ | 213 | 121 |
| `kavitha` | `lsp_account_manager` | ✓ | ✓ | 213 | 121 |
| `deepa` | `lsp_management` | ✓ | ✓ | 213 | 121 |
| `raghav` | `lsp_accounts` | ✓ | ✓ | 213 | 121 |
| `meena` | `lsp_billing_specialist` | ✓ | ✓ | 213 | 121 |
| `ravi`, `bala`, `selvam` | `lsp_driver` | ✗ | ✗ | 0 | 0 |
| `anita`, `nithya` | `lsp_airport_staff` | ✗ | ✗ | 0 | 0 |
| `suresh` | `lsp_delivery_staff` | ✗ | ✗ | 0 | 0 |

Customer principals (`coastal`, `kaveri`, `nilgiri`) hold `owner` on their **own** account and no
membership on Broekman's, so their session's `account_id` is not the tenant's and this screen has
nothing to show them. That is ADR-013's design, not this panel's doing.

### And the shape that made the naive panel dangerous

Six seats above split cleanly into "sees everything" and "sees nothing". **Thirteen of the
twenty-five platform roles do not**: they pass dom064's sell-side gate on `lr_charge_lines` and
fail dom084's cost gate on `lr_cost_lines`.

```
customer  invoice_admin  invoice_approver  invoice_processor  invoice_viewer
lsp_viewer  member  partner  shipper_account_manager  shipper_auditor
shipper_finance_controller  shipper_operations_coordinator  vendor
```

`lsp_viewer` is an **internal LSP seat**, and `member` is the platform's default. For any of them,
the arithmetic over what RLS returns is revenue minus **zero**. Measured on `BLIS/MAA/26/000940`,
inside a transaction that was rolled back so the shared seed was never touched:

| | revenue | cost | gross profit | GP % |
|---|---|---|---|---|
| what an `lsp_viewer` would have been shown | ₹2,966.00 | ₹0.00 | **+₹2,966.00** | **100.0%** |
| what is true | ₹2,966.00 | ₹3,058.00 | **−₹92.00** | **−3.1%** |

A shipment that lost money, reported as a perfect margin, to a seat inside the operator. So the
gate sits **above** RLS, in the service, and the **shape of the response is the authorisation
answer**: `cost_lines` and `gross_profit` are *absent* for a seat without `costs.view` /
`partners.manage` — never an empty array, never a zero. An empty array is a statement about the
shipment; `cost_visible: false` is a statement about the seat, which is the only thing the server
actually knows.

---

## The screens

### 01 · `01-money-panel-auto-rated.png` · the whole LR detail, ops desk

`BLIS/MAA/26/001025`, created during this walkthrough through the desk's own commands
(`CreateBooking` → `CreateDraftLR`, which auto-rates), then costed with
`POST /com/lrs/:id/apply-vendor-rates`. LR numbers 001025+ are issued at run time
(`nerv/SESSIONS.md` allocation state), so nothing in the registry was consumed by hand.

### 02 · `02-charge-and-cost-lines.png` · the panel itself — `AT-DECA-004`

| on screen | row |
|---|---|
| Revenue **₹16,320.00** | `sum(amount_paise) where not is_disbursement` = `1632000` |
| Cost **₹10,240.00** | `sum(lr_cost_lines.amount_paise)` = `1024000` |
| Gross profit **₹6,080.00 · 37.3%** | derived, never stored (docs/01 §11); `gp_pct` `37.25` |
| FREIGHT · **Rate card** · `RC-SI-2026-AIR` · 240 kg × ₹64.00 = ₹15,360.00 | `rate_source = rate_line:6f9f…`, resolved through `customer_rate_lines` → `customer_rate_cards.card_code` |
| PICKUP · **Rate card** · 1 shipment × ₹600.00 | `rate_line:129d…` |
| HANDLING · **Rate card** · 240 kg × ₹1.50 = ₹360.00 | `rate_line:a21d…` |
| MATHADI · **Rate card** · ₹150.00 · *disbursement, excluded from revenue* | `is_disbursement = true`; this is why revenue is ₹16,320 and not ₹16,470 |
| AIR_FREIGHT · **Vendor rate** · `AIRIND` · airline · ₹9,840.00 | `rate_source = vendor_rate:fc…`, `partner_vendors.vendor_code = AIRIND` |
| PICKUP_TRANSPORT · **Vendor rate** · `CCM` · pickup transport · ₹400.00 | `vendor_rate:e8…`, `vendor_code = CCM` |

Provenance is a **column**, not a tooltip, and it has three states because the audit question
docs/01 §9 step 6 exists to answer has three answers: auto-rated from an agreed card (nobody typed
it), overridden (the reason is mandatory — migration dom016 made it a CHECK), or typed by hand.
`rate_line:<uuid>` is not provenance an operator can act on, so it is resolved to the card's code.

### 03 · `03-negative-margin.png` · a shipment that loses money

`BLIS/MAA/26/000940`, seeded. Revenue ₹2,966.00, cost ₹3,058.00, **GP −₹92.00 at −3.1%** in red.
Three of four sell lines are auto-rated (`seed:rate-per-kg`, `seed:flat`); the MATHADI
disbursement and all three cost lines read *Typed by hand*, which is exactly what
`is_auto_rated = false` means and is worth an operator seeing.

A negative margin is the one thing on this panel allowed to be loud. `gp_pct` is `null` when
revenue is zero — undefined, never coerced to 0%.

### 04/05 · `04-driver-refused-full.png`, `05-driver-refused.png` · `ravi`, the same LR

Both halves refuse, and both say **why**, naming the permission:

> **Cost and gross profit are not shown to this seat.**
> Buy-side figures need `costs.view` or `partners.manage` on this account. The server sent no cost
> at all, so nothing here is merely hidden.

That last sentence is a claim, and it is the one the test suite exists to keep true. Over HTTP the
whole response to `ravi` is five keys:

```json
{"lr_number":"BLIS/MAA/26/001025","status":"draft",
 "sell_visible":false,"cost_visible":false,
 "cost_permissions":["costs.view","partners.manage"]}
```

---

## Proof that is not a screenshot

`packages/domain/tests/opsMoneyPanel.integration.test.ts` — 9 assertions across three layers,
wired into `cleanroom-verify.sh` step 8c:

| | |
|---|---|
| MP-01 | the service's permission array is read back out of `pg_policies` and compared to dom084's own. A service that asks a *different* question from the policy is a second opinion, and one of them will be wrong |
| MP-02, MP-03 | RLS, per seat, on the same LR. The suite **plants a cost line of its own** and asserts it **by name**: a seat reading zero is only meaningful if another seat demonstrably reads a row this suite put there. A count or a sum would have been satisfied by the seed alone |
| MP-04 | `grossProfit()` rejects with `CostNotVisibleError` rather than answering |
| MP-05 | `ratingFor()` omits the keys; `'cost_lines' in out` is `false`, not `[]` |
| MP-06 | the privileged seat's GP equals `calculateGrossProfit` run independently over the same lines |
| MP-07 | the fabricated 100% is reproduced from the viewer's own visible rows, and asserted **not** to be what the service serves |
| MP-08, MP-09 | the same refusal over HTTP, through `/auth/login` and the real route |

`makerkit.authenticate_as` throughout, never `tests.authenticate_as` — the latter leaves
`auth.uid()` null, every policy resolves to false, and every "reads 0" assertion in the file would
pass for entirely the wrong reason.

Rule 12 — what was broken on purpose, and the verbatim red — is in
[`deliberate-breaks.txt`](deliberate-breaks.txt), including one defect **in this folder's own
evidence**: the first per-seat census ran without a session and answered "no permissions" for the
operations desk.

---

## What this lane did not do

- **`AT-DECA-004` is two-thirds done.** The register's acceptance text has three clauses: show the
  auto-rated sell lines with their `rate_source` (**done**), gate the buy-side cost lines on a
  permission whose grant list has been censused (**done**), and *"allow an override with the
  mandatory reason the database CHECK already requires"* (**not built**).
  `rateCardService.overrideChargeLine` exists and is correct, but **no HTTP route mounts it** —
  `routes/com.ts` contains no `override` path at all — so that clause needs a route as well as a
  form. It was deliberately not built blind after the database became unreachable:
  `OVERRIDE_PERMISSIONS` is `shipments.manage | invoices.create | invoices.admin`, and the census
  in this folder says **four roles hold one of those and fail the cost gate** — `customer`,
  `invoice_admin`, `shipper_account_manager`, `shipper_operations_coordinator`. That is rule 16
  sitting unexamined on a money *write* path, and shipping an affordance for it without being able
  to run the refusal test would be the same defect this lane exists to have closed.
- **The clean-room and the COM suites were not run** — see the banner at the top of this file for
  what that does and does not invalidate, and for the measurements behind it. In short: the panel
  and the refusal are proven; the tree being green is not.

- **`chargeLineService.grossProfit` is a second implementation of the same arithmetic** with the
  identical hazard, called from `addCostLine` on the ASM-04 late-cost path. It is not gated here:
  no route mounts it, and it belongs to the finance lane's file. Measured on the same database,
  four roles pass its `assertCanPrice` and fail this cost gate — `customer`, `invoice_admin`,
  `shipper_account_manager`, `shipper_operations_coordinator` — so a `GP_RESTATED` event raised by
  one of them would carry a `previous_gp` computed from cost lines it could not see. Named in
  `packages/domain/src/grossProfit.ts` rather than left for someone to find.
- **`GET /ops/lrs/:id` still has no permission gate.** A driver can open the LR detail and read the
  consignor, consignee, addresses, weights and the full event timeline. Nothing about money leaks —
  that is what this lane closed — but "which seats may open an operations screen at all" is a
  question this panel raised and did not answer.
- **No `.tsx` file in this repository is type-checked.** `domestic/tsconfig.json` includes
  `packages/**/*.ts` only, and `@types/react` is not installed in `domestic/node_modules` (which is
  a symlink to the primary checkout's). Every harness screen — six of them — is unchecked. The
  money panel was validated by `vite build` and by the browser instead. `domestic/` itself carries
  **32** `tsc` errors before and after this lane, the same 32 in the same four files.
