# 14 · Demo assumptions register

**Why this exists.** Nine questions (`Q-04` to `Q-12`) could only be answered by Broekman, and when
the demo was built Broekman had not signed. The demo could not wait for them, and it must not
silently bake guesses into the product. So every guess was **named, labeled, and held in one place**,
with the exact swap point, so that when a real answer arrived it would be a configuration change or a
small, located edit, never a rebuild. An assumption that is not in this register does not exist.

**Rule:** code and screens that rest on an assumption carry its ID in a comment or a visible label.
The demo narrative says "assumed" where it is assumed.

**Status, 3 Nov 2026 (TRZ-069).** Broekman answered in writing on 20 Oct (sheet 11 of the v0.3
requirements workbook, OQ-001 to OQ-169). Every row below now says what the answer did to it:
**CONFIRMED** (the assumption stands), **CHANGED** (the answer differs, and the row names the task that
carries the change), or **OPEN** (the client has not answered yet). The original assumption text is
kept as it was, because the code still carries these IDs until each change lands. The detail behind
each verdict is in [What the 20 Oct answers did](#what-the-20-oct-answers-did) below.

| ID | 20 Oct answer | Question | Demo assumption | Where it is encoded | Swap cost when answered |
|---|---|---|---|---|---|
| `ASM-01` | **CONFIRMED** · `OQ-013` | `Q-04` what is an LR | **One LR per consignor and consignee pair, within one booking.** A three-customer truck run is three LRs | `house_records.booking_id` nullable FK; one LR row per pair | Low · if per-vehicle-movement, add a grouping id; rows stay |
| `ASM-02` | **CHANGED** · `OQ-019` · TRZ-230 | `Q-05` LR to master shipment | **One LR rides exactly one master shipment** (FK, not join table). Reroute = new master shipment, LR re-pointed, event logged | `house_records.master_shipment_id` FK | Medium · join table if an LR can split across flights; the FK becomes the first row |
| `ASM-03` | **CHANGED** · `OQ-020` · TRZ-055 | `Q-06` billing weight | **Airline-confirmed weight wins when present; otherwise airport-captured; otherwise driver-captured.** Chargeable = MAX(authoritative, volumetric) | **Hard-coded**, not configuration: `recomputeChargeable` in `domestic/packages/demo-api/server.ts` (`// ASM-03`), `resolveWeight` in `domestic/packages/domain/src/rateCardService.ts`, and the portal projector in migration dom035. There is no `weight.authority_order` key yet; TRZ-055 adds it | Low · a per-customer config key and a resolver change (TRZ-055) |
| `ASM-04` | **CONFIRMED** · `OQ-044` (accruals added: TRZ-218) | `Q-07` revenue finality | **Revenue final at invoice generation; a later cost restates GP on the same LR** with a `GP_RESTATED` event, no provision | `tenant_config` `gp.late_cost_policy` = `restate` | Low · `provision` branch in the GP service |
| `ASM-05` | **CONFIRMED** · `OQ-047` | `Q-08` what consumes a PO | **Invoice ISSUED consumes the PO.** Credit notes reverse the drawdown | `tenant_config` `po.consumption_trigger` = `invoice_issued` | Trivial · `accepted` or `paid` switch the ledger trigger |
| `ASM-06` | **CHANGED** · `OQ-025`, `OQ-050` · TRZ-216 (trigger default: see note 6) | `Q-09` invoice trigger | **POD received triggers invoice eligibility; a user with `invoices.create` releases it manually.** Consolidated customers: calendar-month | `tenant_config` `invoice.trigger` = `pod_received`, `invoice.consolidation` = `calendar_month` | Trivial for the trigger value; the billing modes are new work (TRZ-216) |
| `ASM-07` | **CONFIRMED** · `OQ-048` (PO alerts added: TRZ-220) | `Q-10` PO exhausted mid-shipment | **Operations continue; billing is held and flagged.** Hard stop is a config flip | `tenant_config` `po.exhaustion_behaviour` = `continue_hold_billing` | Trivial |
| `ASM-08` | **CHANGED** · `OQ-006` · TRZ-217 | `Q-11` GSP / IRN | **IRN-ready payload generated; no GSP integrated.** Demo shows the payload, labeled "IRN pending GSP" | `tenant_config` `gst.gsp` = `none` | Medium · provider adapter when chosen |
| `ASM-09` | **CONFIRMED** · `OQ-079` (wording: TRZ-079) | `Q-12` offline conflict wording | **Critical-field conflicts are rejected with the server value shown; the operator acknowledges.** Copy is placeholder, marked `[ASM-09 copy]` on screen | Rejection strings in the code: `domestic/packages/demo-api/server.ts` and the refusal copy in migration dom089. There is no `conflict.copy.*` key | Trivial · replace strings (TRZ-079) |
| `ASM-10` | **OPEN** · `OQ-014` not answered | LR numbering (no samples yet) | **`BLIS/{branch}/{yy}/{seq6}`** as seen in the mock data; branch from origin airport code | `tenant_config` `lr.number_format` + a pure formatter | Low · formatter only |
| `ASM-11` | **CHANGED** · `OQ-159` · TRZ-224 (values still owed) | supplier registrations (founder has not supplied Broekman's) | **The supplier GSTIN, PAN and CIN are INVENTED** — `33AAACB0000B1Z9`, `AAACB0000B`, `U63090TN2026PTC000000` — and every generated document carries a red strip and a diagonal watermark saying so | `tenant_config` `supplier.gstin` / `supplier.pan` / `supplier.cin` / `supplier.legal_name`, seeded by `public.seed_default_supplier_identity()` (migration 076). The values this tenant SHIPPED with are recorded in `supplier.identity_placeholder`, and `public.trz_supplier_identity()` answers `show_placeholder_banner = (not supplier.identifiers_verified) OR is_placeholder` | For several GSTINs: a migration and a series per GSTIN (TRZ-224). For the values: Trivial · set the four real values on the **Settings** screen, then set `supplier.identifiers_verified`. BOTH are required: the flag alone does not clear the banner, and neither does a changed value nobody has confirmed. No template changes, no migration, no release |

## What the 20 Oct answers did

Each note quotes the client's answer (sheet 11, Answer column), says what that means for the row, and names the
task that carries any change. A row carried by another task is **not** changed here: its config value
and its code stay as they are until that task lands, and that task updates this row when it does.

1. **ASM-01 · CONFIRMED (OQ-013).** "One LR per consignor-consignee pair; several LRs are consolidated
   to one master (MAWB). Charges are recorded per LR." The LR grain is unchanged, so no migration.
   The same answer adds that gross profit is captured at master level first and then split to
   customers by chargeable weight: that is new work, carried by **TRZ-221** (#271).
2. **ASM-02 · CHANGED (OQ-019).** "Normally one LR = one master. However, one LR can span multiple
   masters in some scenarios": the LR is split into parts (pieces and weight per part), each linked to
   its own master, and billing stays on the original LR. An offload is not a split (same MAWB, the
   flight changes, pieces tracked per flight). The `master_shipment_id` foreign key cannot hold a split,
   so this is a migration. Carried by **TRZ-230** (#281, the split) and **TRZ-231** (#282, pieces per
   flight and offloads); the ops screens are **TRZ-233** (#284).
3. **ASM-03 · CHANGED (OQ-020, and CR-42 of 28 Oct; requirement R1A-22).** The order is confirmed
   (airline, then airport (CFS), then driver; chargeable = greater of actual and volumetric), but it
   must be "configurable per customer (not hard-coded)". The register said this was already the
   `weight.authority_order` key; it is not. The order is hard-coded in three places (the demo API, the
   rate service and the portal projector), as the "Where it is encoded" cell now says. Carried by
   **TRZ-055** (#106), which adds the per-customer key with a default.
4. **ASM-04 · CONFIRMED (OQ-044).** "A late vendor cost updates the original job's GP", which is
   `restate`, and GP excludes pass-through disbursements, which `grossProfit.ts` already does. The
   answer adds that in the monthly P&L "the original period is not reopened; the difference between
   accrued (tariff) cost and actual cost is recognised in the month the vendor invoice is approved".
   That accrual run is new work, carried by **TRZ-218** (#238). "No provision" still holds for job GP;
   the monthly P&L will use those tariff accruals, and job GP is captured at master level and
   apportioned (TRZ-221). No task found names the recognition of the accrual-to-actual difference in
   the month the vendor invoice is approved; it is raised on the TRZ-069 pull request. No config change.
5. **ASM-05 · CONFIRMED (OQ-047; requirement R1A-38).** "An issued tax invoice draws down the customer
   PO; a credit note restores it. Bookings and deliveries do not consume the PO." No change. The answer
   adds that ops can see the remaining PO balance when booking. TRZ-220 (#240) covers bookings that
   proceed with a warning but does not name the balance at booking, so this is raised on the TRZ-069
   pull request.
6. **ASM-06 · CHANGED (OQ-025, OQ-050).** Two differences:
   - *The trigger.* "Ops marks the shipment as Delivered in Trizel and the invoice can be issued on that
     trigger"; the physical POD is tracked separately and does not block invoicing. The code already
     accepts `invoice.trigger` = `delivered` (`eligibleStates` in `invoiceService.ts`), but the shipped
     default is still `pod_received` (`finConfig.ts`, and the seed functions in migrations dom011 and
     dom096). No task names this default, but TRZ-215 and TRZ-216 both assume drafts are raised on
     Delivered, so neither can pass until the default is `delivered` or every per-shipment customer is
     set to it. **Not changed in TRZ-069**, because it changes what makes an LR billable; it is recorded
     on the TRZ-069 pull request as a note for TRZ-216.
   - *The billing mode.* "Billing mode is a per-customer setting": per shipment (one invoice per
     billing party per master on Delivered) or periodic (weekly, fortnightly or monthly, with a
     cut-off, generated as a draft). Today only `calendar_month` is accepted. Carried by **TRZ-216**
     (#236), after **TRZ-215** (#235); the consolidated format is **TRZ-068** (#185), and the
     airport-to-airport trigger is **TRZ-057** (#237).
7. **ASM-07 · CONFIRMED (OQ-048; requirement R1A-38).** "Trizel blocks invoicing until a new PO is
   issued and loaded. No overrides are allowed ... Operations are not stopped." This is
   `continue_hold_billing`, and the code has no override. The answer adds an automatic follow-up to the
   customer when a PO nears exhaustion (default 80%); OQ-049 adds several live POs per customer, each
   invoice drawn whole from one PO by best fit. Both are carried by **TRZ-220** (#240); the WhatsApp
   message is drafted as `po_nearing_exhaustion` in the TRZ-250 catalogue (not yet merged).
8. **ASM-08 · CHANGED (OQ-006).** "Live IRN and QR generation is in Phase 1, after the invoice is
   issued." Payload-only is no longer enough. `gst.gsp` stays `none` until Broekman Finance names the
   provider and gives sandbox access. Carried by **TRZ-217** (#243), with finalise in **TRZ-215** (#235)
   and failures in **TRZ-182** (#190).
9. **ASM-09 · CONFIRMED (OQ-079; requirement R1A-56).** "Server value wins on conflict. The user is
   told which field changed, old and new values, and why (e.g. 'Weight updated by airport: 412 kg ->
   418 kg'). English only for all users, including vendor drivers, in Phase 1." The rule stands;
   the placeholder copy is replaced in that format by **TRZ-079** (#187), after **TRZ-073** (#107).
   The register named a `conflict.copy.*` key that does not exist; the copy is in code, as the cell
   now says.
10. **ASM-10 · OPEN (OQ-014; requirement R1A-19).** Sheet 11 still reads "Open": "Broekman will
    provide the LR number and House AWB / BL numbering convention, with real examples."
    The placeholder format stays. Since migration 096 the shipped default is tenant-neutral, so the Broekman series is set as tenant data
    once the convention arrives. The job number is a separate reference, **TRZ-271** (#268, OQ-018).
11. **ASM-11 · CHANGED (OQ-159).** "Trizel supports several issuing GSTINs, each with its own invoice
    and credit-note series (OQ-053) and e-invoice credentials. Each branch is mapped to its issuing GSTIN." One
    supplier identity per tenant is not enough. Carried by **TRZ-224** (#242), with branches in
    **TRZ-222** (#241) and the screens in **TRZ-223** (#278). The invented values and the red banner stay
    until Broekman Finance supplies the real registrations and the branch-to-GSTIN mapping.

## Architecture decisions adopted for the demo (founder is the architect)

| Decision | Adopted as | Source |
|---|---|---|
| `DEC-03` shipment model | Parallel domestic aggregate, ocean untouched | ADR-003 |
| `DEC-07` customer projection | Separate read model, never a filtered view | ADR-007 |
| `DEC-08` event model | Outbox + append-only `domain_events`, no broker | ADR-008 · migration 008 |

## What the demo must say out loud

The demo script labels each behaviour by its register row the first time it appears. Since 20 Oct
most rows are confirmed or changed (see the table), so the script says which: for example, "airline
weight wins, as Broekman confirmed in OQ-020; today it is fixed in code, and TRZ-055 makes it a
per-customer setting". A row still OPEN (ASM-10) is said out loud as assumed. This is a strength, not
a hedge: it shows the client where each of their answers lands, and it shows Nagi that the platform
is built to be configured.
