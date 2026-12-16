# 09 · Delivery plan — risk register only

**This is a PARTIAL extract.** TRZ-006 publishes only the generic risk register from `09-delivery-plan.md`. The timeline assessment and the natural cut lines are not here: they bear on commercial commitments and stay with the founder. Ask him if you need them.

---

## 6. Risk register

| ID | Risk | Severity | Mitigation |
|---|---|---|---|
| `R-01` | **No repository access** — the program is planning against a system nobody has read | CRITICAL | `BLK-01`. Request in writing today |
| `R-02` | **Offline sync underestimated** by up to 200 hours | CRITICAL | Vertical slice in Phase 2b. Re-baseline before committing the date |
| `R-03` | **October timeline** — 5.5 engineers at zero slack, against measured velocity that says otherwise | CRITICAL | Agree the reduced scope in §5.2 with the client now, not in October |
| `R-04` | ~~Two live architectures~~ **RESOLVED 18-Aug** — TypeScript decided (`DEC-02`) | HIGH → closed | Re-scope the 414 Java hours in `02` §3 before re-issuing the estimate |
| `R-05` | **Shipment domain mismatch** — ocean model vs domestic MAWB/LR | HIGH | `DEC-03`. Parallel aggregate, do not touch ocean tables |
| `R-06` | **Financial model is greenfield** — invoice, GP, PO, GST all new, and statutory | HIGH | Phase 5 sequenced after charges. Freeze invoice schema before the first live invoice |
| `R-07` | **Committed credential** in git history | HIGH | `BLK-06`. Rotate, do not merely remove |
| `R-08` | **Schema duplication** blocks safe expansion | HIGH | `BLK-05`. Resolve before migration one |
| `R-09` | **Buy-side cost leaking to customers** through the portal | HIGH | `DEC-07`. Separate projection plus RLS tests in CI before the portal ships |
| `R-10` | **App-store review** — external queue on the critical path | HIGH | Entity decided (SVaaN). Pursue private/enterprise distribution (`07` §13) to remove the public review queue entirely; confirm Broekman's device-management model first |
| `R-11` | **Client rate data arriving late** — Broekman enters both sell and buy rates; four work packages stall without it | MEDIUM | Put a date on it at kick-off. It is a dependency, not a courtesy |
| `R-12` | **Data migration** — 48 hours allowed against spreadsheets nobody has seen | MEDIUM | Obtain samples in week one; re-estimate against real volume and quality |
| `R-13` | **Scope re-entry through sprint reviews** — 102 h of contingency is described in exactly those terms | MEDIUM | Exclusions in `02` §2.3 are defended, not discussed |
| `R-14` | **Supplier security review** — ISO 27001-certified parent will ask for artefacts that do not exist | MEDIUM | Produce the RLS inventory during Phase 0. Resolve the SOC 2 claim (`Q-14`) before their review opens |
| `R-15` | **Group CargoWise programme** — Broekman India replacing CargoWise runs counter to an active group standardisation under a named programme manager whose sign-off nobody has | MEDIUM | Founder to surface and name the stakeholder |
| `R-16` | **AEO notification obligation** — if Broekman India holds AEO, a system replacement is a notifiable customs event on a statutory clock | MEDIUM | Confirm AEO status with the client. Currently unverified |
| `R-17` | **IP boundary** — SVaaN's work becomes reusable Trizel product capability with no agreed framework | MEDIUM | Commercial, not technical. Resolve alongside `BLK-08` |

---

