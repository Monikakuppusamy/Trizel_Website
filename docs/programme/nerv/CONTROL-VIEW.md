# NERV CONTROL VIEW — TRIZEL x BROEKMAN — PRODUCTION DELIVERY

**The program-owner surface.** Everything here answers one of:
*what is late · what is blocked · what has no owner · what decision is waiting on me ·
what external dependency can derail us · what is on the critical path ·
how far to UAT · how far to Go-Live.*

---

## Scoreboard

| Metric | Count |
|---|---:|
| Goals | 28 |
| Milestones | 19 |
| Methods | 34 |
| Executable items | 276 |
| &nbsp;&nbsp;of which TASK | 99 |
| &nbsp;&nbsp;of which SUBTASK | 109 |
| &nbsp;&nbsp;of which MICROTASK | 53 |
| &nbsp;&nbsp;of which NANOTASK | 9 |
| &nbsp;&nbsp;of which ATOMIC | 6 |
| Estimated effort (hours) | 3,817 |
| P0 items | 221 |
| On critical path | 161 |
| External dependencies | 46 |
| Requirement gaps | 11 |
| Client / third-party owned | 31 |
| Missing owner | 0 |
| Missing acceptance criteria | 0 |
| Status BACKLOG (nothing started) | 276 |

> Every item is BACKLOG. Nothing has started, because `BLK-01` (repository access) is unresolved.

---

## Decisions waiting on a human

| ID | Question | Recommendation | Owner | Deadline | Impact if delayed | Status |
|---|---|---|---|---|---|---|
| `DEC-01` | Isolation column / multi-tenancy | Reuse account_id and existing RLS helpers | Solution Architect | Before migration one | Contaminates EVERY migration. Retrofit after go-live touches live GST invoices under 6-yr retention | **OPEN** |
| `DEC-02` | Backend topology | Shared TypeScript domain package | Founder | CLOSED 18-Aug | Resolved. 414 Java hours in 02 need re-scoping, not deletion | DECIDED |
| `DEC-03` | Shipment model strategy | Parallel aggregate in 1A. Do not touch ocean tables. Generalise in 1B | Solution Architect | Before schema freeze | Generalising a 25k-LOC / 5.3-month module inside a 10-week window is the fastest way to miss October | **OPEN** |
| `DEC-04` | Mobile framework | React Native on Expo, managed workflow + dev client | Mobile Lead | CLOSED 18-Aug | Resolved. EAS Build/Submit shortens the store path | DECIDED |
| `DEC-05` | Local mobile storage | Plain SQLite, custom schema mirroring the command queue | Mobile Lead | CLOSED 18-Aug | Resolved. Avoids a second sync layer competing with the outbox design | DECIDED |
| `DEC-06` | Offline conflict policy | Server-authoritative. LWW non-critical, reject+escalate on weight/charges/billing/status | Solution Architect | CLOSED 18-Aug | Resolved. Reconciles client's stated rule with architecture position | DECIDED |
| `DEC-07` | Customer data projection | Separate projection or column-level deny. Never a filtered view | Security | Before portal work starts | One RLS mistake exposes Broekman margin to Broekman customers | **OPEN** |
| `DEC-08` | Domain event model | Transactional outbox plus one append-only domain_events table. No broker in 1A | Solution Architect | Before pre-alert/DSR work | Pre-alert and DSR both depend on capture-once-generate-many | **OPEN** |
| `DEC-09` | GP engine | Derived, never stored. Recomputable at any historical point | Backend Lead | With G11 | Stored GP drifts from its inputs and cannot be audited | **OPEN** |
| `DEC-10` | GST / invoice architecture | New AR domain sharing reference data only. Not coupled to InAudit | Solution Architect | Before first live invoice | Statutory records. Restructuring post-issue is a compliance event, not a refactor | **OPEN** |
| `DEC-11` | Finance PO model | New domain, renamed to avoid collision. Append-only drawdown ledger | Backend Lead | With G12 | A mutable balance column on a financial control will drift silently | **OPEN** |
| `DEC-12` | Document storage | Extend existing store. Documents inherit their record's access control | Backend Lead | With G14 | POD photos and GST invoices are customer-confidential | **OPEN** |
| `DEC-13` | Notification architecture | Per-customer event/channel/recipient config, driven by the event spine | Backend Lead | With G15 | WhatsApp is in the channel enum but excluded from 1A — needs a degrade path | **OPEN** |
| `DEC-14` | Device management | Registration + remote revocation + minimum version floor, whichever path | Security | Before G25 store path | Also decides whether private/enterprise distribution is even available | **OPEN** |
| `DEC-15` | Multi-modal architecture | Transport Leg abstraction now. Mode never hardcoded into business logic | Solution Architect | With G04 | Client requires all 5 modes representable in schema from 1A | **OPEN** |
| `DEC-16` | AI boundaries | No new AI in Phase 1A. Rules decide, AI interprets | Solution Architect | With G02 | Existing Gemini extraction is buy-side and points the wrong way | **OPEN** |
| `DEC-17` | Store distribution path | Pursue private/enterprise first. Confirm Broekman device model | Mobile Lead | Week 1 | Public path puts an uncontrollable external review queue on the critical path | **OPEN** |
| `DEC-18` | GSP / IRN provider | IRN-ready payload in 1A, integration when provider is chosen | Broekman Finance | Before M8 | IRN-ready passes a demo and fails a statutory filing | **OPEN** |

**14 of 18 decisions still open.**

---

## External dependencies that can derail us

| ID | Item | Counterparty | Lead time | Gates | Owner |
|---|---|---|---|---|---|
| `T-0100` | Secure repository and database access for SVaaN engineers | Nagi Rangaraj / Malvin SCM | Unknown — 1 to 14 days | M0 | Program Director |
| `T-0110` | Close the signed scope baseline | Suresh + Nagi Rangaraj | Unknown | M0 | Program Director |
| `T-0140` | Confirm Broekman device and MDM model | Broekman IT | not established | M0 | Mobile Lead |
| `T-0104` | Escalate if no response within 48 hours | Founder | not established | M0 | Founder |
| `T-0141` | Surface the group CargoWise stakeholder position | Broekman Rotterdam group | not established | M0 | Founder |
| `T-0142` | Resolve the public SOC 2 Type II claim | Nagi / Malvin SCM | not established | M0 | Founder |
| `T-0115` | Resolve the IP and reusable-platform boundary | Founder | not established | M0 | Founder |
| `T-0143` | Confirm Broekman AEO status and notification obligation | Broekman Business Owner | not established | M0 | Broekman Business Owner |
| `T-2500` | Achieve mobile distribution readiness | Apple, Google, Broekman IT | 2-8 weeks depending on path | M14 | Mobile Lead |
| `T-2503` | Confirm whether Broekman can enrol devices in MDM | Broekman IT | not established | M14 | Broekman IT |
| `T-0121` | Run a domain workshop with Broekman operations | Broekman Operations | not established | M1 | Product Owner |
| `T-0114` | Agree the reduced Phase 1A scope that fits the date | Program Director | not established | M0 | Program Director |
| `T-0126` | Run a finance workshop with Broekman accounts | Broekman Finance | not established | M1 | Product Owner |
| `T-0131` | Choose the GSP for IRN, or confirm payload-only for 1A | GSP vendor | Procurement dependent | M1 | Broekman Finance |
| `T-0213` | Obtain data migration source samples | Broekman Operations | not established | M1 | Database Engineer |
| `T-2504` | Confirm Broekman holds or will create an Apple Business Manager account | Broekman IT | Days to weeks | M14 | Broekman IT |
| `T-2510` | Establish the Apple Developer Program account | Apple | 2 days to 4+ weeks — entity verification is the variable | M14 | Mobile Lead |
| `T-2514` | Obtain or confirm the SVaaN D-U-N-S number | Dun & Bradstreet | Up to 5 business days if new, longer if data disputed | M14 | Founder |
| `T-2530` | Establish the Google Play Console account | Google | Days to weeks — organisation verification is the variable | M14 | Mobile Lead |
| `T-2313` | Book the UAT window with Broekman | Broekman Operations | Must be booked weeks ahead | M11 | Program Director |
| `T-2551` | Publish a privacy policy at a stable public URL | Legal | not established | M14 | Legal |
| `T-2524` | Respond to Apple verification requests | Apple | Apple may call to verify — unpredictable timing | M14 | Founder |
| `T-2534` | Respond to Google verification requests | Google | not established | M14 | Founder |
| `T-2100` | Provision push notification service | Expo / FCM / APNs | 1-3 days | M9 | DevOps |
| `T-2101` | Confirm email dispatch capacity and domain authentication | Resend | not established | M9 | DevOps |
| `T-2302` | Write the booking-to-POD operational scenarios | Broekman Operations | not established | M11 | Broekman Operations |
| `T-2303` | Write the financial scenarios | Broekman Finance | not established | M11 | Broekman Finance |
| `T-2563` | Add Broekman field testers to the test tracks | Broekman IT | not established | M14 | Mobile Lead |
| `T-0503` | Build vendor onboarding workflow | Broekman Operations | not established | M7 | Broekman Operations |
| `T-2610` | Execute the data processing and privacy agreements | Legal | not established | M13 | Legal |
| `T-2620` | Approve and load customer rate cards | Broekman Business Owner | not established | M13 | Broekman Business Owner |
| `T-2621` | Load and approve vendor buy rates | Broekman Business Owner | not established | M13 | Broekman Business Owner |
| `T-2103` | Decide and provision the GSP / IRN integration | GSP vendor | Procurement dependent — weeks | M9 | Broekman Finance |
| `T-2310` | Provision the UAT environment | DevOps | not established | M11 | DevOps |
| `T-1800` | Produce the supplier security review pack | Broekman Information Technology | not established | M13 | Security |
| `T-2600` | Approve operational SOPs | Broekman Operations | not established | M13 | Broekman Operations |
| `T-2570` | Execute the chosen distribution release | Apple, Google | Review queue — days to weeks, outside our control | M14 | Mobile Lead |
| `T-2623` | Configure GST registration details | Broekman Finance | not established | M13 | Broekman Finance |
| `T-2312` | Create and brief UAT users | Broekman Operations + Finance | not established | M11 | Product Owner |
| `T-2572` | Resolve review rejections | Apple, Google | not established | M14 | Mobile Lead |
| `T-2622` | Configure Finance POs for launch customers | Broekman Finance | not established | M13 | Broekman Finance |
| `T-2573` | Confirm install on a real Broekman field device | Broekman IT | not established | M14 | Broekman IT |
| `T-2323` | Obtain formal business sign-off | Broekman Business Owner | not established | M12 | Broekman Business Owner |
| `T-2710` | Train Broekman operations and accounts teams | Broekman Operations + Finance | not established | M16 | Product Owner |
| `T-2814` | Run a first live shipment end to end | Broekman Operations | not established | M16 | Broekman Operations |
| `T-2822` | Reconcile the first invoice cycle | Broekman Finance | not established | M17 | Broekman Finance |

---

## Requirement gaps — cannot be built as specified

| ID | Item | Owner | Gates |
|---|---|---|---|
| `T-0111` | Identify which Suresh holds signing authority | Founder | M0 |
| `T-0122` | Define what an LR is in BLIS terminology | Broekman Operations | M1 |
| `T-0123` | Confirm whether an LR can span multiple master shipments | Broekman Operations | M1 |
| `T-0124` | Establish the authoritative billing weight | Broekman Operations | M1 |
| `T-0127` | Define when revenue becomes final and how late costs are handled | Broekman Finance | M1 |
| `T-0128` | Define what consumes a Finance PO | Broekman Finance | M1 |
| `T-0129` | Define the invoice trigger and who may pull it | Broekman Finance | M1 |
| `T-0130` | Define PO exhaustion behaviour for operations | Broekman Finance | M1 |
| `T-0801` | Implement LR numbering to BLIS convention | Backend Lead | M5 |
| `T-1513` | Degrade the WhatsApp channel safely | Backend Lead | M9 |
| `T-2105` | Register the IndiGo IDG manual process as an SOP, not an integration | Broekman Operations | M9 |

---

## Critical path — computed, not asserted

The longest dependency chain by cumulative effort. This is the spine: every item
below waits on the one above it, so a slip anywhere moves Go-Live by the same amount.

**11 items · 672 cumulative hours.**

| # | ID | Item | Owner | Effort | Gates |
|---:|---|---|---|---:|---|
| 1 | `T-1600` | Stand up the React Native / Expo application skeleton | Mobile Lead | 40h | M6 |
| 2 | `T-1700` | Implement the offline sync engine | Mobile Lead | 180h | M6 |
| 3 | `T-1610` | Build the driver module | Mobile Lead | 56h | M7 |
| 4 | `T-2204` | Run system integration testing | QA Lead | 80h | M10 |
| 5 | `T-2320` | Execute UAT | Product Owner | 80h | M12 |
| 6 | `T-2321` | Resolve UAT defects | Backend Lead | 80h | M12 |
| 7 | `T-2322` | Run regression after defect resolution | QA Lead | 24h | M12 |
| 8 | `T-2323` | Obtain formal business sign-off | Broekman Business Owner | 4h | M12 |
| 9 | `T-2810` | Execute the go-live checklist | Program Director | 16h | M16 |
| 10 | `T-2820` | Run 30-day hypercare | Program Director | 80h | M17 |
| 11 | `T-2830` | Complete handover | Program Director | 32h | M18 |

Separately, **161 items** are hand-flagged as gating their own milestone —
see `cp` in the tracker. Those matter locally; the chain above is what moves the end date.

---

## Milestones and distance to the two that matter

| ID | Milestone | Target day | Items | P0 | Effort (h) |
|---|---|---:|---:|---:|---:|
| `M0` | Project Baseline Approved | 1 | 16 | 15 | 48 |
| `M1` | Ground Truth Established | 10 | 30 | 25 | 222 |
| `M2` | Architecture Approved | 15 | 10 | 10 | 99 |
| `M3` | Schema Ready | 25 | 4 | 4 | 50 |
| `M4` | Core Platform Ready | 40 | 12 | 6 | 130 |
| `M5` | Booking-to-LR Workflow Ready | 55 | 13 | 10 | 189 |
| `M6` | Mobile Alpha (Slice Proven) | 50 | 20 | 18 | 508 |
| `M7` | Operations Workflow Ready | 70 | 12 | 9 | 244 |
| `M8` | Financial Engine Ready | 85 | 23 | 18 | 300 |
| `M9` | Integration Complete | 95 | 26 | 9 | 527 |
| `M10` | System Integration Testing Complete | 105 | 6 | 5 | 180 |
| `M11` | UAT Ready | 110 | 9 | 9 | 144 |
| `M12` | UAT Complete | 125 | 4 | 4 | 188 |
| `M13` | Production Readiness Approved | 132 | 19 | 17 | 300 |
| `M14` | Store Distribution Ready | 120 | 53 | 45 | 330 |
| `M15` | Production Deployment | 136 | 2 | 2 | 36 |
| `M16` | Go-Live | 140 | 10 | 8 | 148 |
| `M17` | Hypercare Complete | 170 | 3 | 3 | 120 |
| `M18` | Handover Complete | 180 | 4 | 4 | 54 |

**Distance to UAT Ready (M11): day UAT Ready.** **Distance to Go-Live (M16): day Go-Live.**
Day numbers are relative and begin only when `BLK-01` clears.

---

## Milestones that cannot be scheduled yet

| Milestone | Blocked on | Reference | Owner | Why it matters |
|---|---|---|---|---|
| `M0` — Project Baseline Approved | Signed scope + repo access date | BLK-01, BLK-08 | Nagi / commercial | Day 1 does not start until access is granted. Every other day number floats on this. |
| `M14` — Store Distribution Ready | Store distribution path confirmed | Q-13 refinement | Broekman IT + SVaaN | Public store review = weeks of external queue. Private/enterprise = days. Path unknown. |
| `M11` — UAT Ready | UAT window agreed with Broekman ops | Client availability | Broekman Operations | UAT needs their operations team for ~2 weeks. Not yet booked. |
| `M16` — Go-Live | Go-live date agreed | Business decision | Broekman Business Owner | Target is 'early Q4 2026'. Not a date. Cutover day affects AEO notification clock. |

---

## Work owned by the client or a third party

31 items. SVaaN cannot complete these, only chase them.

| ID | Item | Owner | Gates |
|---|---|---|---|
| `T-0143` | Confirm Broekman AEO status and notification obligation | Broekman Business Owner | M0 |
| `T-2323` | Obtain formal business sign-off | Broekman Business Owner | M12 |
| `T-2620` | Approve and load customer rate cards | Broekman Business Owner | M13 |
| `T-2621` | Load and approve vendor buy rates | Broekman Business Owner | M13 |
| `T-0127` | Define when revenue becomes final and how late costs are handled | Broekman Finance | M1 |
| `T-0128` | Define what consumes a Finance PO | Broekman Finance | M1 |
| `T-0129` | Define the invoice trigger and who may pull it | Broekman Finance | M1 |
| `T-0130` | Define PO exhaustion behaviour for operations | Broekman Finance | M1 |
| `T-0131` | Choose the GSP for IRN, or confirm payload-only for 1A | Broekman Finance | M1 |
| `T-2103` | Decide and provision the GSP / IRN integration | Broekman Finance | M9 |
| `T-2303` | Write the financial scenarios | Broekman Finance | M11 |
| `T-2622` | Configure Finance POs for launch customers | Broekman Finance | M13 |
| `T-2623` | Configure GST registration details | Broekman Finance | M13 |
| `T-2822` | Reconcile the first invoice cycle | Broekman Finance | M17 |
| `T-2503` | Confirm whether Broekman can enrol devices in MDM | Broekman IT | M14 |
| `T-2504` | Confirm Broekman holds or will create an Apple Business Manager account | Broekman IT | M14 |
| `T-2573` | Confirm install on a real Broekman field device | Broekman IT | M14 |
| `T-0122` | Define what an LR is in BLIS terminology | Broekman Operations | M1 |
| `T-0123` | Confirm whether an LR can span multiple master shipments | Broekman Operations | M1 |
| `T-0124` | Establish the authoritative billing weight | Broekman Operations | M1 |
| `T-0125` | Define the offline conflict outcome in operator language | Broekman Operations | M1 |
| `T-0503` | Build vendor onboarding workflow | Broekman Operations | M7 |
| `T-2105` | Register the IndiGo IDG manual process as an SOP, not an integration | Broekman Operations | M9 |
| `T-2302` | Write the booking-to-POD operational scenarios | Broekman Operations | M11 |
| `T-2304` | Write offline field scenarios | Broekman Operations | M11 |
| `T-2600` | Approve operational SOPs | Broekman Operations | M13 |
| `T-2601` | Define the exception-handling process | Broekman Operations | M13 |
| `T-2814` | Run a first live shipment end to end | Broekman Operations | M16 |
| `T-2551` | Publish a privacy policy at a stable public URL | Legal | M14 |
| `T-2610` | Execute the data processing and privacy agreements | Legal | M13 |
| `T-2611` | Approve terms of use for the customer portal | Legal | M13 |

---

## Effort by owner role

| Owner role | Items | Effort (h) |
|---|---:|---:|
| Backend Lead | 62 | 935 |
| Mobile Lead | 50 | 889 |
| DevOps | 24 | 239 |
| Founder | 18 | 32 |
| Product Owner | 16 | 300 |
| Database Engineer | 14 | 141 |
| Program Director | 13 | 176 |
| Solution Architect | 12 | 181 |
| Security | 12 | 103 |
| QA Lead | 12 | 252 |
| Broekman Operations | 11 | 75 |
| Broekman Finance | 10 | 64 |
| UX/UI | 6 | 78 |
| Frontend Lead | 6 | 264 |
| Broekman Business Owner | 4 | 50 |
| Broekman IT | 3 | 6 |
| Legal | 3 | 32 |

---

## Risk register

| ID | Risk | P | I | Sev | Owner | Trigger | Status |
|---|---|---|---|---|---|---|---|
| `R-01` | No repository access — planning against a system nobody has read | HIGH | CRITICAL | **CRITICAL** | Program Director | No written grant by Day 3 | OPEN |
| `R-02` | Offline sync underestimated — 90h costed vs ~300h independent estimate | HIGH | CRITICAL | **CRITICAL** | Mobile Lead | Spike exceeds 3 days for basic queue+replay | OPEN |
| `R-03` | October at full scope not achievable on measured velocity | HIGH | CRITICAL | **CRITICAL** | Program Director | Day 40 reached without M4 | OPEN |
| `R-04` | Store review external queue blocks go-live | MEDIUM | HIGH | **HIGH** | Mobile Lead | Public path confirmed as only option | OPEN |
| `R-05` | Shipment domain mismatch — ocean model vs domestic MAWB/LR | MEDIUM | HIGH | **HIGH** | Solution Architect | Any PR modifying ocean shipment tables | OPEN |
| `R-06` | Financial model is greenfield AND statutory | HIGH | HIGH | **HIGH** | Backend Lead | GST logic unverified by Day 85 | OPEN |
| `R-07` | Committed Gemini credential in git history | HIGH | HIGH | **HIGH** | Security | Not rotated by Day 5 | OPEN |
| `R-08` | Duplicate schema generations block safe expansion | HIGH | HIGH | **HIGH** | Database Engineer | Ambiguity unresolved at M2 | OPEN |
| `R-09` | Buy-side cost leaking to customers via portal | MEDIUM | CRITICAL | **HIGH** | Security | Any portal query touching cost columns | OPEN |
| `R-10` | Broekman rate data arrives late — 4 work packages stall | MEDIUM | HIGH | **HIGH** | Broekman Business Owner | No rate file by Day 30 | OPEN |
| `R-11` | Data migration against spreadsheets nobody has seen | MEDIUM | MEDIUM | **MEDIUM** | Database Engineer | No samples by Day 15 | OPEN |
| `R-12` | Scope re-entry through sprint reviews | HIGH | MEDIUM | **MEDIUM** | Program Director | Any excluded item in a sprint commitment | OPEN |
| `R-13` | Supplier security review requests artefacts that do not exist | HIGH | HIGH | **HIGH** | Security | Broekman opens vendor review before M13 | OPEN |
| `R-14` | Public SOC 2 Type II claim cannot be evidenced | MEDIUM | CRITICAL | **HIGH** | Founder | Procurement asks for the report | OPEN |
| `R-15` | Group CargoWise programme conflicts with this replacement | MEDIUM | HIGH | **HIGH** | Founder | Group IT raises objection | OPEN |
| `R-16` | AEO notification obligation on a statutory clock | LOW | HIGH | **MEDIUM** | Broekman Business Owner | AEO status confirmed as held | OPEN |
| `R-17` | IP boundary — SVaaN work becomes Trizel product with no framework | HIGH | HIGH | **HIGH** | Founder | Scope signed without IP clause | OPEN |
| `R-18` | UAT team unavailable — Broekman ops needed ~2 weeks | MEDIUM | HIGH | **HIGH** | Product Owner | No UAT window agreed by M4 | OPEN |
| `R-19` | No staging environment for client UAT | MEDIUM | HIGH | **HIGH** | DevOps | No staging found at M1 | OPEN |
| `R-20` | Driver devices are BYOD — blocks enterprise distribution and MDM | MEDIUM | MEDIUM | **MEDIUM** | Mobile Lead | BYOD confirmed | OPEN |

---

## Assumption register

*An assumption must never silently become a requirement.*

| ID | Assumption | Validate by | Owner | Impact if wrong |
|---|---|---|---|---|
| `A-01` | The Trizel platform contains what TRIZEL_PLATFORM_OVERVIEW.md describes | Repository audit | Solution Architect | Every REUSE/EXTEND classification and the entire estimate is wrong |
| `A-02` | Existing account model can carry a Broekman tenant without a new isolation axis | Read actual RLS policies | Solution Architect | Schema redesign; every migration changes |
| `A-03` | Weight-break pricing for air freight already exists in rate cards | Inspect rate_card schema + code | Backend Lead | Largest claimed reuse win disappears; G06 grows |
| `A-04` | Reuse percentages in the effort estimate are derived from something | Ask author for derivation, or re-derive | Program Director | Estimate has no evidentiary basis; re-baseline required |
| `A-05` | SVaaN will be granted repository and database access | Written confirmation from Nagi | Founder | Engagement model changes entirely — spec-only, no build |
| `A-06` | RLS coverage on existing tables is complete | Policy-by-policy inventory | Security | Security remediation before any new work; supplier review fails |
| `A-07` | A staging environment exists for Broekman UAT | Inspect deployment config | DevOps | Provision from scratch; adds infra work before M11 |
| `A-08` | Broekman field devices can be enrolled in MDM (enterprise distribution possible) | Ask Broekman IT | Mobile Lead | Forced onto public store path; R-04 severity rises to CRITICAL |
| `A-09` | Broekman will enter their own sell and buy rate data | Confirm owner + date at kick-off | Program Director | SVaaN absorbs data-entry effort not in the estimate |
| `A-10` | Existing charge-code catalogue can carry SAC codes and a disbursement flag | Inspect charge code schema | Backend Lead | GST engine grows; new reference tables needed |
| `A-11` | 'Early Q4 2026' means end of October | Confirm the actual date with Broekman | Program Director | All day numbers re-anchor; cut lines change |
| `A-12` | One LR always belongs to exactly one customer and one master shipment | Confirm with Broekman ops (Q-05) | Product Owner | Foreign key becomes a join table. Expensive to change after data exists |

---

## Completeness audit

| Dimension | Coverage | Basis |
|---|---:|---|
| Requirement coverage | 85% | docs/01 requirements mapped to goals; 8 requirement gaps still open |
| Architecture coverage | 70% | 4 of 7 critical ADRs still unwritten; schema blueprint not written |
| Engineering coverage | 90% | All domains decomposed; depth varies by risk deliberately |
| QA coverage | 85% | Strategy, RLS, financial, SIT, failure-mode all present; test data depends on client |
| UAT coverage | 80% | Planned from day one; scenarios depend on client authorship |
| Deployment coverage | 85% | Env, CI/CD, migration, rollback, backup, monitoring all present |
| External dependency coverage | 95% | 46 identified with counterparty and lead time |
| Business readiness | 80% | SOPs, escalation, rate/PO/GST loading present; all client-owned |
| Operational readiness | 75% | Runbook, support model, hypercare present; on-call staffing unresolved |
| Go-live readiness | 90% | Formal checklist with evidence requirements, not assertions |

> **Percentages do not override blockers.** The plan is ~85% complete and still
> **cannot start**, because `BLK-01` gates everything. A high score with an unmet
> launch gate is still a launch failure.

---

## Definition of Done

A task is DONE when its evidence exists — not when someone says 'completed'.

| Item type | Evidence required |
|---|---|
| Code | Implemented · reviewed · tests pass · deployed to target env · acceptance verified |
| Database | Migration applied · constraints verified · RLS verified · rollback tested |
| Mobile | Build generated · tested on a real device · offline tested · sync tested |
| UAT | Scenario executed · evidence captured · defects resolved · business acceptance recorded |
| Account setup | Account created · verification complete · ownership documented · credentials in vault · login tested |
| Document | Written · reviewed · approved by named owner · versioned |
| Client-owned | Written confirmation from the named person. A verbal yes is not evidence |
