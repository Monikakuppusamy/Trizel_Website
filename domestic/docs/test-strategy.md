# Test strategy and defect register · Phase 1

**Version 1.0 · owner: QA lead · requirement 1A-OPR-006 · 29 October 2026** · changes go through a pull
request like code (section 11)

One strategy for the whole project. It applies the same way to every task on the delivery register,
whether the work is in the domestic module (`domestic/`), the platform (`apps/web`, `packages/`) or
the database (`apps/web/supabase/migrations`). Individual tasks do not get their own test strategies.
A task's "Done when" says *what* must be true, and this document says *how* that is verified, graded
and recorded.

**Where it sits among the specifications.** Scope comes from the *Requirements and Alignment Workbook
v0.3* (20 October 2026), per "00 READ ME FIRST". The *Integrated QA / UAT Test Plan v0.8* is partly
stale. Its layer table (§4), gates (§22), severity scheme (§23) and automation priorities (§27) are
replaced by sections 2, 4, 5 and 7 below. Its test catalogues (§7–§19) are still useful, with the
gaps listed in section 10.

---

## 1 · Principles

1. **A test that has never failed proves nothing.** Every new assertion is run once against the broken
   behaviour, and the red run is recorded next to the green one (`nerv/BUILD-RULES.md`).
2. **Authorisation is tested at the database, not the menu.** Access rules are asserted as an
   authenticated session with row-level security in force, never as the service role
   (`domestic/docs/isolation-convention.md`).
3. **Evidence names the rows behind it.** A screenshot proves what was drawn. The database rows prove
   it was true. Browser evidence carries both.
4. **A merged pull request is not a working screen.** A task closes against its "Done when", observed
   in the product, not against a green check.
5. **Money, tax and tenant isolation are never "minor".** A defect in any of them starts at S2 and is
   S1 if it reaches a customer, another tenant, an issued document or a filing (section 5).

---

## 2 · Verification layers

Every change passes the layers that apply to what it touches, in order. V1–V4 are the developer's,
and V5–V7 are QA's and the client's.

| Layer | What it proves | Tool and location | Owner |
|---|---|---|---|
| **V1 Static** | Types, lint, no secrets committed | `tsc --noEmit` (`apps/web`; `domestic/tsconfig.json` covers `.ts` and `.tsx`), ESLint, `scripts/scan-secrets.sh` | Developer |
| **V2 Unit** | Rules, calculations, validators and state guards in isolation | Vitest: `apps/web/**/__tests__/`, `domestic/packages/domain/tests/` | Developer |
| **V3 Database** | Constraints, row-level security, grants, security-definer gates, cross-tenant isolation, triggers | pgTAP: `apps/web/supabase/tests/`, `domestic/migrations/tests/` | Developer |
| **V4 Integration and clean room** | The whole stack builds from an empty database. Every migration applies in order, and services and APIs behave correctly against real data | `domestic/scripts/cleanroom-verify.sh` (verdict `PASS` / `FAIL` / `INCOMPLETE`); `*.integration.test.ts` | Developer (review level L1, section 3) |
| **V5 Browser and evidence** | Each screen does what its acceptance says, for each permitted role and each refused role | Playwright (`apps/e2e/tests/`, `domestic/playwright.config.ts`); evidence folders `domestic/docs/evidence/<date>-<topic>/` with a README | QA with the developer |
| **V6 System test on `develop`** | Each screen and journey against its acceptance criteria (workbook v0.3, sheet 12), with real sign-in per role | A checklist per screen or module, results and evidence recorded | QA |
| **V7 UAT** | The client accepts the business journeys | The UAT scenario register (`docs/17-uat-script.md`, re-baselined to workbook v0.3), run by the client's named testers on a staging environment the client can log in to (1A-PLT-012); the UAT and go-live command pack as template. Everything sent to the client (requests, results, defects) is drafted by QA and sent by Sai (CR-39) | Client testers (operations, finance, airport) + QA; the client's authorised signatory accepts |

**Which layers a change needs:**

| Change touches | Layers before merge |
|---|---|
| Documentation only | No test layer; the L1 verdict is still pasted, because L1 runs on every pull request (section 3) |
| Application code (`apps/web`, `packages/`, `domestic/packages`) | V1, V2; V5 when a screen changes |
| Database migrations, RLS, functions | V1, V3, V4 |
| Anything that crosses modules, APIs or roles | V1–V5 |

V6 and V7 run per release on shared environments, not per pull request.

**Non-functional checks** run at V6 and again before go-live:

| Area | Target (source) | How |
|---|---|---|
| Performance | Common screens under 2 s at 20 client users; on-screen reports under 10 s at about 1,000 LRs a month; a load test at 100 concurrent users across tenants without errors (1A-PLT-023, OQ-130) | Load run with representative data; result recorded |
| Security | MFA for admin and finance; no cross-tenant read or write; external CERT-In empanelled penetration test (OQ-087–093) | V3 isolation suites, **also run against the hosted environment before go-live with the result recorded** (1A-PLT-002); the external test before go-live (1A-SEC-003) |
| Resilience | Restore from the latest backup into an isolated environment; recovery point 1 hour, recovery time 4 hours (1A-PLT-015); incident procedure with 2-hour notification (1A-SEC-010) | Restore drill with the observed times recorded against the targets; procedure walkthrough |
| Field devices | The staff field app certified on each physical handset model in use, Android included; the vendor-driver job link passes the offline script on a low-end Android phone with weak signal (1A-MOB-014, 1A-MOB-016) | The device certification sheet, filled in by the person holding the phone |
| Accessibility | WCAG 2.1 AA as good practice, not contractual: keyboard reach, visible focus, status never by colour alone (1A-PLT-024) | Spot checks on representative screens |
| Data | 8-year retention; hosting in Mumbai | Configuration review |

---

## 3 · Independent review

The building agent never approves its own work. Every pull request passes L1 and L2 before it is
merged, and L3 as well where the table says (START HERE, CR-38):

| Level | Reviewer | Reviews | Passes when |
|---|---|---|---|
| **L1 · Engine clean room** | `domestic/scripts/cleanroom-verify.sh`, run from a fresh clone | Reproducibility: the change builds, migrates and tests green from empty | The verdict, with the run's database name and counts, is pasted into the pull request, naming any lines that were already red before the change (`docs/00-getting-started.md` §6); the change adds no new red line |
| **L2 · Reviewer agent** | A separate agent session that did not write the change, given only the code and the goal, never the author's reasoning, and briefed to find defects | The change against its issue's "Done when", these principles and the evidence | It states that "Done when" is met, citing the evidence, or lists what is missing; its output is posted **unedited** on the pull request |
| **L3 · Named human** | Senthil, technical authority | Changes to money, security, tenancy, authentication or migrations | Senthil approves on the pull request. Nothing in those areas merges on an agent's word alone |

The accountable owner named on each task answers for its outcome and makes the judgement calls an
agent cannot: waivers, and accepting a "Done when" that needed a decision. A merged pull request is
not a working screen: Monika accepts each ported surface in the product. The QA lead settles
disputed severities.

---

## 4 · Entry and exit criteria

| Gate | Entry (to start) | Exit (to pass) |
|---|---|---|
| **Pull request** | The issue has a "Done when" (for a defect fix, the defect's expected result, section 6); the branch is cut from and up to date with `domestic/phase-1a`, the only integration branch | The layers for the change (section 2) are green, or red only on lines already named red on the base (section 3); `npx tsc --noEmit` clean or no worse than the base (not needed for a documentation-only change); for an `apps/web` slice, `domestic/scripts/check-slice-pattern.py` exits 0; new assertions shown red once; docs updated in the same pull request; L1 verdict pasted; L2 output posted, stating that "Done when" is met (for a "(part of …)" pull request, which part of it this covers); L3 approval where section 3 requires it; title carries the task id, with `Closes #` for a whole task, or `Refs #` and "(part of <task id>)" for part of one |
| **Promote to `develop`** | Merged pull requests; L1 on the merge commit adds no new red line to those already named on the base (section 3); no open S1, except in a fix-only promotion (below) | Deployed and migrations applied (`domestic/docs/PROMOTION.md`); smoke check of sign-in and each module's landing screen |
| **System test on `develop` (V6)** | Release deployed; real users provisioned per role; test data recorded | Every check run with evidence; no open S1; every open S2 assigned, with its fix planned before UAT entry |
| **Promote to `qa` / UAT entry** | V6 exit met for the release; client masters, active rates and live POs loaded (no history, OQ-095/096); the UAT data pack signed off by the client as representative (1A-DAT-010); performance run done; staging environment the client can log in to; named testers, booked window and authorised signatory confirmed by the client | Every entry criterion checked and **the result recorded in the run record before UAT starts** (AC-1A-OPR-006-1); no open S1 or S2; every S3 dispositioned (fix, defer with owner and date, or waive); environment stable for a full working day |
| **UAT exit / go-live** | UAT scenarios executed by the client's testers | **Every scenario has a recorded result** (pass, fail with its defect, or blocked with the reason) and **no open S1 or S2** (AC-1A-OPR-006-2); signed acceptance by the client's authorised signatory; restore drill and incident procedure evidenced; penetration-test findings closed or accepted |

A gate that cannot be run is recorded as **Blocked** with the reason, never skipped
(`domestic/docs/GATE-finding-silently-skipped-steps.md`).

**Fix-only promotion.** A promotion that carries only the fix for an open S1 or S2, and nothing else,
may pass the "Promote to `develop`" and "Promote to `qa`" gates while that defect is still open, so
that the fix can reach the environment where the defect was found. The defect stays open until it is
verified there (section 6). In a fix-only promotion, the "no open S1" and "0 open S1 or S2" counts in
the gates above and the thresholds below exclude the defects that promotion fixes, and the release's
other results carry over from the release already on `qa`: its V6 exit, data pack, performance run
and stable working day. Only the checks for the fixed defects and the regression pack for their area
(section 7) are re-run on `develop` before the fix goes to `qa`. The exception never applies to UAT
exit / go-live, which always needs no open S1 or S2 (1A-OPR-006).

### Measurable exit thresholds

A gate passes only when its numbers are met, not on a judgement that "it looks done":

| Gate | Threshold |
|---|---|
| Pull request | 100% of the layers required for the change (section 2) run, and green or red only on lines already named red on the base (section 3); 0 skipped tests added; every new assertion has a recorded red run; L1, L2 and, where required, L3 recorded on the pull request |
| System test on `develop` | 100% of in-scope acceptance criteria executed; 100% of failed checks linked to a defect; regression pack (section 7) green, or red only on lines already named red on the base; 0 open S1 |
| UAT entry | V6 thresholds met; 100% of entry criteria checked and recorded; 0 open S1 or S2; 100% of S3 dispositioned; performance targets met at 100 concurrent users |
| UAT exit / go-live | 100% of scenarios with a recorded result; 0 open S1 or S2 (1A-OPR-006); acceptance signed; restore drill passed within the last 30 days |

### UAT and requirement 1A-OPR-006

1A-OPR-006 (workbook v0.3) asks for named testers, a booked window, a
signatory, entry criteria, a scenario register, defect rules and exit criteria. This strategy defines
the rules; the client and the UAT plan supply the rest.

| 1A-OPR-006 element | Where it is met |
|---|---|
| Entry criteria, recorded before UAT starts (AC-1A-OPR-006-1) | UAT entry gate above; result kept in the run record (section 8) |
| Exit criteria: every scenario has a recorded result, no P0 or P1 defect open (AC-1A-OPR-006-2) | UAT exit gate above; P0/P1 means S1/S2 here (section 5) |
| Defect rules | Sections 5 and 6 |
| Scenario register | The UAT scenario register, re-baselined to workbook v0.3 |
| Named testers (operations, finance, airport team), booked window, authorised signatory | Provided by the client's Business Head; confirmed before UAT entry |
| Staging environment the client can log in to | 1A-PLT-012; UAT cannot start without it |

### How the gates are enforced today

Nothing blocks a merge automatically yet (`docs/infra/01-devops.md` §3, `.github/pull_request_template.md`):

- The organisation allows `local_only` actions, so any workflow step that uses an external action
  fails at startup. `workflow.yml` (typecheck, lint, secret scan) therefore fails too; the only live
  pull-request check is `evidence-counts.yml`.
- The organisation is on the GitHub Free plan, so branch protection and required checks are refused on
  this private repository.
- `develop`, `qa` and `main` do not exist yet. Every pull request targets `domestic/phase-1a`. The
  environments are created by the steps in `domestic/docs/PROMOTION.md`; until then the gates
  "Promote to `develop`", V6 and "Promote to `qa`" are recorded as **Blocked**, never skipped.

Until that changes:

1. The **author** pastes into the pull request description the commands run and their results for every
   required layer, including the L1 verdict line with its database name, which every pull request carries (section 3).
2. The **L2 reviewer** checks that the pasted results match the change and refuses approval if a
   required layer is missing.
3. A pull request merged without that evidence is **reverted**, not fixed forward. The revert is
   recorded on the task.
4. When actions and branch protection are available, the same layers become required status checks,
   and this subsection is removed in a version bump.

---

## 5 · Severity scheme

| Severity | Definition | Examples | Default priority | Treatment |
|---|---|---|---|---|
| **S1 · Blocker** | Data that reaches another tenant, a customer, an issued document or a filing it must not reach; data corruption or loss; wrong money or tax reaching a customer, an issued document or a filing; a core journey cannot be completed; system unusable | A customer sees another customer's shipment; an issued invoice carries the wrong GST; an invoice number is reused | P0 | Stop. No promotion except the fix itself, and UAT pauses until it is verified. Not waivable |
| **S2 · Critical** | A core function fails with no acceptable workaround, or a money, tax or isolation defect that has not yet reached a customer, another tenant, an issued document or a filing | A core operation cannot be saved; cost or margin is shown to an internal role that must not see it; a report total does not reconcile to its source records | P1 | Fix before UAT entry (promotion to `qa`); 1A-OPR-006 also requires none open at UAT exit. Not waivable |
| **S3 · Major** | Important function impaired, a workaround exists | A filter does not narrow; a refusal shows the wrong reason; a screen needs a reload to show a change | P2 | Fix before release where practical; otherwise defer or waive (see the rules below) |
| **S4 · Minor** | Cosmetic, copy, layout; no effect on data or decisions | Misaligned column; wrong capitalisation; truncated label | P3 | May be deferred with an owner; no date needed |

Rules:

- **Raise, never lower, on doubt.** The QA lead decides disputed severities.
- **Test environments count as real.** On `develop` and `qa`, a test tenant, a test document that has
  been issued and the client's UAT testers are treated as another tenant, an issued document and a
  customer. Severity describes the defect, not the environment it was found on.
- **Isolation and money floor.** A defect touching tenant isolation, cost or margin visibility, tax,
  document numbering or PO drawdown is never below S2.
- **Deferral and waiver.** An S3 or S4 may be **deferred**: it will be fixed later by a named owner (an S3 also
  by a stated date; an S4 may wait in the backlog). Or it may be **waived**: the accountable owner accepts it as not fixed in this release,
  with the reason and an end date written on the issue and the `waived` label applied. An S1 is never
  deferred. An S2 is never deferred: during system test it may stay open only with an owner and a fix
  planned before UAT entry (section 4). Neither is ever waived.
- **Not a defect.** A change in what the client wants is a change request, labelled `type: change-request`,
  with no severity.
- **Severity and priority are separate.** S1–S4 grade a defect's impact; P0–P3 rank work on the
  delivery register. A defect starts at its default priority (S1 → P0, S2 → P1, S3 → P2, S4 → P3).
  Whoever triages may raise the priority, writing the reason on the issue; the severity does not change.
- **UAT exit rule.** 1A-OPR-006 requires "no open P0 or P1 defect" at UAT exit. Here that means no open
  S1 or S2 defect, whatever priority a defect was later given.
- **The v0.8 defect grades are retired.** The QA / UAT Test Plan v0.8 graded defects P0–P4; use S1–S4
  instead, and treat its P4 (enhancement) as a change request.

---

## 6 · Defect register

**The register is GitHub Issues on `trizel-ai`** and is shared by every task. A defect is an issue
with the label `defect` and exactly one severity label.

| Label | Colour | Meaning |
|---|---|---|
| `defect` | `#B60205` | A verified failure against a requirement, test or acceptance criterion |
| `S1` | `#B60205` | Blocker (section 5); default priority P0 |
| `S2` | `#D93F0B` | Critical (section 5); default priority P1 |
| `S3` | `#FBCA04` | Major (section 5); default priority P2 |
| `S4` | `#C5DEF5` | Minor (section 5); default priority P3 |
| `waived` | `#5319E7` | An S3 or S4 the accountable owner accepts as not fixed in this release, with the reason and an end date on the issue (section 5). S1 and S2 are never waived |
| `type: change-request` | `#0E8A16` | A new or changed requirement; not a defect, no severity |

These labels exist on the repository (created 29 October 2026). A defect is raised as a GitHub issue
carrying the details listed below: from the web through the existing "Bug Report" form (the only route,
because blank issues are disabled), or from the command line with `gh issue create --label defect`. At
triage the QA lead makes sure the issue carries `defect` (replacing the form's `bug`), one severity label
and one priority label, using the repository's existing `P0`–`P3` labels.

**Who files a defect.** Whoever finds it, inside SVaaN. A defect reported by the client's testers or
anyone outside SVaaN is entered by QA; replies to the client go through Sai (CR-39).

**Every defect records:**

- severity;
- the requirement id from workbook v0.3 (for example `1A-FIN-004`);
- the test or check id that found it;
- the environment and build (commit SHA);
- the role and user used, with no password;
- the handset model, operating system and browser (testers record these with every result);
- the data identifiers involved;
- steps, expected and actual result;
- evidence: a screenshot plus the records behind it, without secrets or personal data.

**Lifecycle:**

1. **Open.** Raised by whoever found it.
2. **Triaged.** The QA lead applies the severity label (`S1`–`S4`) and the priority label (`P0`–`P3`): the
   default for the severity, or higher with the reason written as a comment on the issue, within the respond time for its severity in the fix targets below.
3. **Fix.** The fix pull request says `Refs #<defect>`, not `Closes`, because a merge is not a verification.
   It passes the pull-request gate (section 4) with the defect's expected result in place of a "Done
   when", and its title carries the defect number, or the task id when the defect belongs to a task.
4. **Verified.** The original test is re-run, plus regression for the area, on the environment where the
   defect was found, and on every other environment whose build still carries the defect. Evidence is
   posted on the issue.
5. **Closed.** The verifier closes it, never the author of the fix. A reopened defect keeps its history.

**Fix targets** (proposed; they become binding once the accountable owner agrees them):

| Severity | Respond | Fix or mitigate |
|---|---|---|
| S1 | Same working day | Fixed, or the change rolled back, within 1 working day |
| S2 | 1 working day | Before the next promotion to `qa`; an S2 found on `qa` is fixed in a fix-only promotion (section 4) |
| S3 | 3 working days | Within the current release, or deferred with an owner and a date |
| S4 | Next triage | Backlog; no release dependency |

Defects are triaged at least twice a week while a release is in system test or UAT, and daily while
any S1 or S2 is open; a newly raised S1 or S2 is triaged within its respond time above, without
waiting for the next scheduled triage.

---

## 7 · Regression and automation

**The regression pack** is re-run whenever its area changes, and in full before every promotion to
`qa`. These areas break silently and cost the most when they do:

| Area | What is re-run | Layer |
|---|---|---|
| Tenant isolation and role visibility | The cross-tenant, cost-visibility and persona-role pgTAP suites; the negative-path API census | V3, V4 |
| Money and tax | GST split (CGST+SGST vs IGST), invoice and credit-note numbering, PO drawdown and reversal, gross profit | V2, V3, V4 |
| Lifecycle rules | LR state machine, invoice lifecycle (issued invoices are never cancelled; credits are the only reversal) | V2, V3 |
| Core journey | Booking → LR → pickup → airport → MAWB and pre-alert → delivery and POD → invoice | V5 |
| Reports | Each report total reconciled against its source records | V4, V6 |

**Automation order** for what is still manual (waves, not task priorities):

| Wave | Automate |
|---|---|
| 1 | Sign-in and role access per role; cross-tenant isolation; the core journey end to end; invoice, tax and PO calculations |
| 2 | Customer portal views; field-app critical actions; notifications; document access; report reconciliation smoke checks |
| 3 | Broad screen regression, edge-case permutations, visual and accessibility checks |

---

## 8 · Test results reporting

Every test run that a gate depends on leaves a record, so "what was tested in this release" has one
answer.

- **Per pull request:** the pasted layer results and the L1 verdict in the pull request description
  (section 4).
- **Per release on `develop`, `qa` and UAT:** a run record in `domestic/docs/test-runs/<date>-<environment>.md`
  (the folder is created by the first run record), holding:
  - date and environment;
  - build (commit SHA) and data set used;
  - checks run, passed, failed and blocked, by module;
  - the handset model, operating system and browser used for each result;
  - defects raised, linked;
  - regression pack result;
  - the gate decision and who made it.
- **Evidence** for browser checks lives in an evidence folder (`domestic/docs/evidence/<date>-<topic>/` with a
  README) and is linked from the run record.

---

## 9 · Test data

- **Development and QA use synthetic data only:** the platform `seed.sql` and the domestic
  `seed-demo*.sql` tenant. No live customer financial or personal data.
- **Seeds are deterministic.** A check names the record it used. Where dates matter (ageing, "today"
  views), the check records the run date.
- **UAT uses the client's own masters, active rates and live POs.** No history is migrated (OQ-095, OQ-096).
- **UAT users are real accounts per role.** Demo logins are not used for acceptance.
- **No test messages a real recipient.** WhatsApp and email tests go to test recipients only, labelled
  as tests; reaching a production recipient needs an explicit, recorded confirmation (1A-NOT-018).

---

## 10 · Coverage gaps to close

Phase 1 scope changed on 20 October. These areas have no test catalogue yet:

| Area | Source |
|---|---|
| 17 reports (was 13) | workbook v0.3; SRS §18, §28 |
| Read-only customer portal (bookings removed) | SRS §1.3, §16 |
| Live e-invoicing: IRN and GSP | Brief 2 |
| CargoWise One push | Brief 1 |
| Two-way WhatsApp | Brief 3 |
| Vendor-driver job link | Brief 4 |
| Accruals and P&L; several GSTINs; branch scoping; billing modes; PO selection | workbook v0.3 |
| Performance at 100 concurrent users | OQ-130 |

---

## 11 · Changes to this strategy

This document changes only through a pull request reviewed like code, at L2 at least. Each change bumps
the version: minor for wording and clarifications, major for a change to a gate, a threshold, a
severity definition or the register. Each change also adds a row here.

| Version | Date | Change |
|---|---|---|
| 1.0 | 29 October 2026 | First version (TRZ-110) |
