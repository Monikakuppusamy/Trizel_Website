# ADM-06 · Vendors (partner network) · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-035
**Desk:** promoted administration desk → Vendors. Harness equivalent: `domestic/packages/ui-harness/src/admin/Vendors.tsx`
**Server:** `domestic/packages/demo-api/routes/plt.ts` · `GET /plt/vendors` and `GET /plt/vendors/:id` need one of `vendors.view`, `vendors.manage`, `partners.manage` · `PATCH /plt/vendors/:id` (vendor details, or a rate's validity window through `public.trz_set_vendor_rate_window`) needs `vendors.manage` or `partners.manage`. Creating a vendor or a buy rate is `POST /com/vendors` / `POST /com/vendor-rates` in `routes/com.ts`, gated on `vendors.manage` or `partners.manage` in `rateCardService.ts`. Underneath, `public.trz_vendor_detail` is `security_invoker`, and migration 064's cost policy returns zero rows to a seat without a vendors permission.
**Requirements (workbook v0.3):** 1A-VEN-001, 1A-VEN-002, 1A-VEN-010, 1A-IAM-003
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-admin/README.md` · `04-vendor-validity-windows.png` · `05-driver-two-permissions.png` · the cost-visibility probe table; `domestic/migrations/tests/com_buyside_confidentiality.test.sql` (VIEW-01c)
**Seats:** (demo seat → equivalent real-sign-in seat; role mapping unconfirmed, GAP-S01)
- `deepa/board` (`lsp_management`): `vendors.view` only; reads.
- `priya/ops` (`lsp_operations_manager`): `vendors.view` only; reads.
- `kavitha/rates` (`lsp_account_manager`, the commercial desk): `vendors.manage` + `partners.manage`; may change windows.
- `ravi/pickup` (`lsp_driver`): none; refused. Customers `coastal`, `kaveri`: no membership on the operator's account; never reach this.
**Data:** from `domestic/scripts/seed-demo-com.sql` (which also seats `kavitha` as `lsp_account_manager`): `AIRIND` (airline · `AIR_FREIGHT` · slab · from 2026-02-24 · open · 4 brackets), `BLISIB` (interbranch · `INTERBRANCH` · per kg · 800p), `CCM` (pickup transport · per shipment · 40 000p = ₹400.00), `MLM` (delivery transport · per shipment · 45 000p = ₹450.00); all windows current.

## Before you start
- Record the `develop` commit SHA as deployed (prepared against `2e53508`).
- Choose one `CCM` rate for step 7 and note its `effective_from` / `effective_to`; restore it at the end.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Sign in as `deepa/board`; open Vendors | The four vendors with category, rate count and how many rates are current, expired or future | 1A-VEN-001 | `2026-08-23-admin/04-vendor-validity-windows.png` | ☐ Pass ☐ Fail |
| 2 | Filter by each category in turn | Categories offered: airline, pickup transport, delivery transport, interbranch, destination agent or partner, airport terminal or CFS handling (the six OQ-043 values of the `public.vendor_category` enum, dom078 and dom187). Each filter narrows the list to that category | 1A-VEN-001 | `2026-08-23-admin/04-vendor-validity-windows.png` | ☐ Pass ☐ Fail |
| 3 | Open `AIRIND` | Buy rate `AIR_FREIGHT` · slab · from 2026-02-24 · open ended · **current** · 4 brackets | 1A-VEN-002 | `2026-08-23-admin/04-vendor-validity-windows.png` | ☐ Pass ☐ Fail |
| 4 | Open `CCM`, `MLM` and `BLISIB` | `CCM` per shipment ₹400.00; `MLM` per shipment ₹450.00; `BLISIB` per kg 800p; each **current** | 1A-VEN-002 | `2026-08-23-admin/04-vendor-validity-windows.png` | ☐ Pass ☐ Fail |
| 5 | Read the window column | Each rate's window is shown **evaluated** (current / expired / future), not as two bare dates; values match `trz_vendor_detail.window_state` | 1A-VEN-001, 1A-VEN-002 | `2026-08-23-admin/04-vendor-validity-windows.png` | ☐ Pass ☐ Fail |
| 6 | Sign in as `priya/ops`; open Vendors | Same list and detail as management (the ops desk holds `vendors.view`) | 1A-IAM-003 | `2026-08-23-admin/README.md` probe table (`priya` reads 4 buy rates) | ☐ Pass ☐ Fail |
| 7 | Sign in as `kavitha/rates`; on the chosen `CCM` rate, **Edit window** and set the end date to yesterday | Saved; the rate now reads **expired**; vendor list's expired count rises by one. Then clear the end date (blank = open ended): it reads **current** again | 1A-VEN-001, 1A-VEN-002 | `PATCH /plt/vendors/:id` (no screenshot) | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup`: hover Vendors, then call `GET /plt/vendors` | Tab disabled; the **server** answers 403: *"You need one of vendors.view, vendors.manage, partners.manage on this account to read the partner network."* | 1A-IAM-003, 1A-VEN-010 | `2026-08-23-admin/05-driver-two-permissions.png` (README §05) | ☐ Pass ☐ Fail |
| N2 | Field seats (`ravi`, `anita`) count buy rates and cost lines on the account | **0** buy rates and **0** cost lines, while the same seats read all shipments: buy side never reaches a field user, by policy rather than by route | 1A-VEN-010 | `2026-08-23-admin/README.md` probe table; VIEW-01c | ☐ Pass ☐ Fail |
| N3 | `deepa/board` and `priya/ops` press **Edit window** on a rate and save (or send the `PATCH` directly) | The **server** answers 403: *"You need one of vendors.manage, partners.manage on this account to change the partner network."* Window unchanged. (The harness shows the Edit window button to read-only seats; only the server refuses) | 1A-IAM-003 | route check in `plt.ts` (no screenshot) | ☐ Pass ☐ Fail |
| N4 | Any seat requests `GET /plt/vendors?category=courier` | 400 `UnknownVendorCategory`: *"category must be one of airline, pickup_transport, delivery_transport, interbranch, destination_agent, terminal_handling"* | 1A-VEN-001 | `plt.ts` category guard (no screenshot) | ☐ Pass ☐ Fail |

## Checked against TRZ-035
| TRZ-035 acceptance | How this checklist covers it |
|---|---|
| Available to management and ops seats per the permission matrix | Steps 1–6: both read the partner network. **Neither may change it**: per dom061 only `lsp_account_manager` and `lsp_owner` hold `vendors.manage`, so step 7 needs the commercial seat and N3 refuses management and ops. See open items |
| Served by the backend API | Every read and the window change go through `/plt/vendors*`; N1, N3 and N4 are made against the API |
| Screen-specific clause | Not applicable to this screen |

CR-42: these steps run on the promoted desk with real sign-in, served by the backend API; the harness evidence they reproduce is unchanged.

## Not covered, or open
- **Category count disagrees in three places:** the workbook (1A-VEN-001) and the IMP-02 template say **six** fixed categories (adding destination agent or partner, and airport terminal or CFS handling); the database enum (dom078) and the screen have **four**; the 23 Aug evidence text says **five** (written before dom078). TRZ-035 must settle it; steps 2 and N4 test the four that exist.
- **An ended vendor cannot be newly assigned** (1A-VEN-001): not shown on this screen. The cost rating skips a vendor with no current rate (`no_vendor_rate`), but no evidence shows an inactive vendor (`is_active = false`) refused at assignment. Check in the operations checklist.
- **Creating a vendor or a buy rate** is API-only (`/com/vendors`, `/com/vendor-rates`); the harness Vendors screen has no create form. No acceptance step possible here until the desk has one.
- **Management cannot edit vendors** under the current matrix; TRZ-035 says admin surfaces are for "management and ops seats". Needs a decision against the client catalogue (GAP-S01).
- **Read-only seats are shown Edit window**: the screen offers a control the server will refuse. Courtesy defect, not a security one.
- **`customer` platform role holds `vendors.view`**: not a live leak (no customer principal holds a seat on the operator account), and the seat is refused on People (ADM-02 N3). The root fix is a named follow-up (`VEN-09`). Cost visibility: if raised, not below S2. Still open on `2e53508` (VEN-09 still in `rol_membership_authority.test.sql`).
- **The vendor's own validity window is not on this screen.** 1A-VEN-001 asks for a validity window on the vendor; dom079 added `partner_vendors.valid_from` / `valid_to` and `trz_vendor_detail.vendor_window_state`, but `Vendors.tsx` shows and edits only the **rate** windows, and `PATCH /plt/vendors/:id` cannot set `valid_from` / `valid_to`. Steps 5 and 7 therefore prove the rate window (1A-VEN-002) and only the rate half of 1A-VEN-001.
- **Checked on `2e53508`:** the four-value `vendor_category` enum (dom078) and `VENDOR_CATEGORIES` in `rateCardService.ts` are unchanged; dom123's new pricing gates are on customer rate cards and LR lines, not `vendor_rates`. `routes/com.ts` changed only in a header comment about the rate-apply tier (TRZ-195).

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching isolation, cost visibility, tax identity or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
