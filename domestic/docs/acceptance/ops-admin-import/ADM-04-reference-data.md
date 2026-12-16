# ADM-04 · Reference data · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-035
**Desk:** promoted administration desk → Reference data. Harness equivalent: `domestic/packages/ui-harness/src/admin/Reference.tsx`
**Server:** `domestic/packages/demo-api/routes/plt.ts` · `GET /plt/reference` needs `reference_data.view` or `reference_data.manage` · `POST /plt/reference/airports`, `POST /plt/reference/charge-codes`, `POST /plt/reference/brackets` need `reference_data.manage` (and the airport write goes through `public.trz_upsert_domestic_airport`, which demands it again)
**Requirements (workbook v0.3):** 1A-PLT-004, 1A-MST-007, 1A-RAT-010, 1A-IAM-003
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-admin/README.md` · `02-reference-maa.png` · `05-driver-two-permissions.png` · `06-airport-created.png`; `domestic/migrations/tests/plt_cost_visibility.test.sql` LOC-01, LOC-03
**Seats:** (demo seat → equivalent real-sign-in seat; role mapping unconfirmed, GAP-S01)
- `deepa/board` (`lsp_management`): `reference_data.manage`; reads and writes.
- `priya/ops` (`lsp_operations_manager`), `raghav/ledger` (`lsp_accounts`): `reference_data.view`; read only.
- `ravi/pickup` (`lsp_driver`): neither; refused.
**Data:** from `domestic/scripts/seed-demo.sql`: 10 domestic airports including `MAA` Chennai International Airport; 13 charge codes (`charge_tax_attributes`); 8 weight brackets (4 sell, 4 buy); `tenant_config` `gst.default_rate_pct` = 18. New airport: `IXM` · Madurai Airport · Madurai · Tamil Nadu.

## Before you start
- Record the `develop` commit SHA as deployed (prepared against `2e53508`).
- Confirm `IXM` does not yet exist (`select 1 from public.locations where location_code = 'IXM'`); if it does, use another unused IATA code and say which.
- Record counts of airports, charge codes and brackets before you start.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Sign in as `deepa/board`; open Reference data | Pill reads *"You may edit these"*. Airports (10), charge codes with SAC (13), weight brackets (8: 4 sell, 4 buy). The GST rate shown is the stored `gst.default_rate_pct` (18), not a literal | 1A-PLT-004, 1A-MST-007 | `2026-08-23-admin/02-reference-maa.png` | ☐ Pass ☐ Fail |
| 2 | Type `MAA` in the airport search | The list narrows from 10 to 1: `MAA` · Chennai International Airport · Chennai · Tamil Nadu (matches `public.locations`) | 1A-MST-007 | `2026-08-23-admin/02-reference-maa.png` | ☐ Pass ☐ Fail |
| 3 | Read the cities and states area | The screen states that cities and states are **derived** from the airports, not maintained (there is no states table) | 1A-MST-007 | `2026-08-23-admin/02-reference-maa.png` | ☐ Pass ☐ Fail |
| 4 | Add `IXM` · Madurai Airport · Madurai · Tamil Nadu | *"Saved IXM."*; airports go from 10 to 11; searching `Madurai` finds it. Row: `IXM` · Madurai Airport · Madurai · Tamil Nadu · `AIRPORT` | 1A-MST-007, 1A-PLT-004 | `2026-08-23-admin/06-airport-created.png` | ☐ Pass ☐ Fail |
| 5 | Read the charge-code table | Each taxable code shows its SAC and GST %; each disbursement shows *Disbursement*, no SAC and 0% | 1A-PLT-004, 1A-RAT-010 | `2026-08-23-admin/02-reference-maa.png` | ☐ Pass ☐ Fail |
| 6 | Add a taxable charge code with SAC `996531` and GST 18% (use a test code name) | *"Saved <code>."*; the row appears with its SAC and 18% | 1A-PLT-004, 1A-RAT-010 | `POST /plt/reference/charge-codes` (no screenshot) | ☐ Pass ☐ Fail |
| 7 | Deactivate one weight bracket, then reactivate it | *"Deactivated the <n>kg bracket."* then *"Reactivated the <n>kg bracket."*; the Active column follows. There is no "new bracket" control: the screen says creating one is creating a rate line | 1A-PLT-004 | `POST /plt/reference/brackets` (no screenshot) | ☐ Pass ☐ Fail |
| 8 | Sign in as `priya/ops`; open Reference data | Tab opens; pill reads *"Read only for your role"*; no add forms and no bracket buttons | 1A-IAM-003 | `Reference.tsx` `can_manage` (no screenshot) | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup` calls `GET /plt/reference` directly | The **server** answers 403: *"You need one of reference_data.view, reference_data.manage on this account to read the reference tables."* | 1A-IAM-003 | `2026-08-23-admin/05-driver-two-permissions.png` (README §05) | ☐ Pass ☐ Fail |
| N2 | `priya/ops` calls `POST /plt/reference/airports` with a test airport | 403: *"You need one of reference_data.manage on this account to maintain the airport list."* Nothing written | 1A-IAM-003 | route check in `plt.ts`; `pltNegativePaths.integration.test.ts` (every gated route × every seat) | ☐ Pass ☐ Fail |
| N3 | `ravi/pickup` attempts the same airport write | Refused: 403 at the API; the function `trz_upsert_domestic_airport` raises `42501` if reached | 1A-IAM-003 | LOC-03 in `plt_cost_visibility.test.sql` | ☐ Pass ☐ Fail |
| N4 | `deepa/board` adds a **taxable** charge code with no SAC | Refused (400) by the `charge_tax_attributes_disbursement_shape` check: a taxable line must carry a SAC; nothing saved | 1A-PLT-004 | `Reference.tsx` note on the check (no screenshot) | ☐ Pass ☐ Fail |

## Checked against TRZ-035
| TRZ-035 acceptance | How this checklist covers it |
|---|---|
| Available to management and ops seats per the permission matrix | Steps 1–7 as management (read and write); step 8 and N2 as the ops desk (read only per dom061) |
| Served by the backend API | Every read and write goes through `/plt/reference*`; N1–N3 are made against the API |
| Screen-specific clause | Not applicable to this screen |

CR-42: these steps run on the promoted desk with real sign-in, served by the backend API; the harness evidence they reproduce is unchanged.

## Not covered, or open
- **A charge code without a SAC cannot be used on an invoice line** (1A-PLT-004): an invoicing check, not on this screen. Cover it in the finance checklist.
- **Airline and flight master data** (1A-MST-007): this screen holds airports only; no airline or flight maintenance is evidenced here.
- **`public.locations` is globally writable**: its platform policies are `USING (true)` / `WITH CHECK (true)` for `authenticated`, so any signed-in user on any tenant can insert, rename or delete an airport by going round the gated function (LOC-01 asserts it is still open). This screen's own write is gated; the table is not. Cross-tenant write: if raised, not below S2. Still open on `2e53508`: dom117 records LOC-01 as a hole it does not close, and no later migration changes the `locations` policies.
- **TRZ-279 does not touch this screen.** It made the platform's global `public.charge_codes` writable by a super-admin only; this screen writes the per-account `public.charge_tax_attributes` (through `trz_upsert_charge_code`, dom065), whose write gate is still dom064's `reference_data.manage`.
- The bracket write gate (dom064 `weight_brackets_admin_update`) also admits `rate_cards.edit`, which the ops desk holds, so the database would accept a bracket edit from the ops desk that the route refuses (N2 pattern). Not exercised here.
- **Cities and states** are derived, not maintained; there is no states master.
- Who should hold `reference_data.manage` among the client's roles is unconfirmed (GAP-S01).

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching isolation, cost visibility, tax identity or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
