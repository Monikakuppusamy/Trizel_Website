# NERV — Trizel × Broekman Execution System

**Version:** 1.0 · 18 August 2026
**Status:** LIVING — regenerate after every dataset change

---

## 1. What this is

The complete execution tree for taking Trizel × Broekman from today's state to a production go-live and handover. **276 executable items**, every one with an owner, acceptance criteria and evidence requirement.

It is deliberately not a Jira backlog and not an engineering task list. It includes the work that is *not* engineering — accounts, legal, finance configuration, client-owned data entry, training, store distribution — because those are what actually stop a go-live.

## 2. Files

| File | Purpose | Edit? |
|---|---|---|
| `data_core.py` | Mission, goals, milestones, calendar gates, decision / risk / assumption registers | **YES — this is the source** |
| `data_tasks_a.py` | Tasks for G01–G14 | **YES** |
| `data_tasks_b.py` | Tasks for G15–G28, incl. store distribution to ATOMIC depth | **YES** |
| `build.py` | Generator + integrity checks + computed critical path | Only to change the views |
| `master-tracker.csv` | One row per item, machine-readable | **NO — generated** |
| `nerv-tree.json` | Full dataset for programmatic use | **NO — generated** |
| `EXECUTION-VIEW.md` | Hierarchical tree, for people doing the work | **NO — generated** |
| `CONTROL-VIEW.md` | Program-owner surface | **NO — generated** |

**One dataset, two views.** Both views derive from the same rows, so they cannot drift apart. Edit the data, then:

```bash
python3 build.py .
```

The generator refuses to pass integrity if any item has no owner, no acceptance criteria, an unknown parent, an unknown goal or milestone, or a dependency that does not exist.

## 3. How this maps onto the real NERV system — read before seeding anything

Scarlet's Nerve is real and implemented in `notoxic-universe`. Its actual hierarchy:

```
Mission → NerveGoal → NerveMilestone → NerveTask { TASK | SUBTASK | MICROTASK | NANOTASK | ATOMIC }
```

**Three deviations from the requested structure, forced by the real schema:**

| Requested | Reality | How this dataset handles it |
|---|---|---|
| 9 levels incl. **METHOD** | 8 levels. **There is no METHOD level** in `NerveTaskGranularity` | Method is carried as a *field* on every item, not a tree level. You still get the grouping; it maps 1:1 onto Nerve without an invented level |
| 13 statuses incl. **BLOCKED** | `NerveTaskStatus` = PENDING, RUNNING, SUCCEEDED, FAILED, SKIPPED, CANCELLED. **No BLOCKED** | Tracker carries its own status column. Blocked work is visible via `deps` + the blocker table in the control view, not via a status Nerve does not have |
| Every item has an **owner** | `NerveTask` has `createdByRole` (FOUNDER \| SCARLET \| SYSTEM) and `createdByName` — provenance, not assignment. **No owner field** | Owner is a first-class column here. On seeding it would have to go into `metadata` Json, where the Nerve UI cannot filter on it |

### 3.1 The larger point: Nerve executes agent work, not human work

Nerve's fourteen atomic handlers are all machine actions:

```
agent-run · apply-edit · db-noop · git-checkout-branch · git-commit-push
http-fetch · llm-generate · log-message · open-pr · run-shell
send-email · send-telegram · web-search · founder-approval-request
```

Its own schema comments define ATOMIC as *"one DB write, one webhook fire, one prompt completion."* Exactly one handler involves a person: `founder-approval-request`.

**So Nerve can represent human involvement only as "ask the founder to approve."** It has no way to model *"Broekman IT confirms the MDM model"*, *"Apple verifies the legal entity"*, or *"Broekman Finance signs off the GST configuration"* — and those are 46 of the 276 items here.

**Consequence — do not bulk-seed this tree into production Nerve.** Nerve has a mission orchestrator and a watchdog that act on PENDING tasks. Loading ~230 human tasks it cannot execute would either stall the orchestrator or have it attempt work that isn't its to do. Two of its handlers (`send-email`, `send-telegram`) reach outside parties.

### 3.2 The seeding path that does work

Seed **only** the genuinely agent-executable subset, and keep the rest here:

| Category | Where it lives | Why |
|---|---|---|
| Repository audit sub-tasks, schema inspection, test runs, report generation | **Nerve** — real `agent-run` / `run-shell` / `llm-generate` work | Scarlet can actually do these |
| Founder decisions (`DEC-*`), approvals | **Nerve** as `founder-approval-request` | The one human handler that exists |
| Everything client-owned, external, legal, financial configuration, training, store distribution | **This tracker** | Nerve has no vocabulary for it |

Filter for candidates: `owner` in (Solution Architect, Database Engineer, QA Lead, DevOps) **and** `cls` = IMPLEMENTATION NECESSITY **and** the acceptance criteria is machine-checkable.

`nerve-tree.json` is shaped so a seed script can walk it. **No seed script is included deliberately** — writing to the production Nerve database is a founder decision, not a side effect of generating a plan.

## 4. Reading the two views

**Execution view** — for the people doing the work. Grouped by goal, full tree, every item's acceptance criteria, dependencies, lead times and required documents inline.

**Control view** — for the program owner. Answers, in order: scoreboard · decisions waiting on a human · external dependencies that can derail us · requirement gaps · the computed critical path · milestone distances · milestones that cannot be scheduled yet · client-owned work · effort by role · risks · assumptions · completeness audit · definition of done.

## 5. What the numbers say

| | |
|---|---:|
| Executable items | 276 |
| Estimated effort | 3,817 h |
| Critical path (computed longest chain) | 11 items · 672 h |
| External dependencies | 46 |
| Requirement gaps | 11 |
| Open decisions | 14 of 18 |
| Risks | 20 |
| Assumptions | 12 |

**3,817 hours against the 2,340 in the priced estimate.** The difference is not padding — it is the non-engineering work the estimate never counted: accounts, legal, SOPs, training, client data loading, store distribution, UAT preparation, and the 46 external dependencies. Some of those hours are Broekman's, not SVaaN's; `CONTROL-VIEW.md` splits effort by owner role so you can see whose.

The computed critical path runs **Expo skeleton → offline sync engine → driver module → SIT → UAT → defect resolution → regression → sign-off → go-live → hypercare → handover.** Offline sync is 180 h of a 672 h chain — 27% of the spine in one item, and the one item whose estimate is least trusted. That is an independent confirmation of `R-02`.

## 6. Keeping it living

This tree is a snapshot of what is knowable on 18 August 2026, and about a third of it rests on assumptions (`A-01` to `A-12`) that the repository audit will confirm or destroy.

**Regenerate when:**
1. The repository audit completes — most `A-*` assumptions resolve, and G04/G06 task shapes will change
2. Any `DEC-*` closes — record it in `data_core.py` and re-run
3. The offline spike reports — `T-1700`'s 180 h is the single largest estimate in the tree
4. Scope is cut or moved — the cut lines are in `docs/09` §5.2
5. A new dependency is discovered during implementation — add it rather than working around it

**The rule that keeps it honest:** an assumption must never silently become a requirement. If work proceeds on an unvalidated assumption, it stays in the assumption register with its impact-if-wrong recorded, until someone validates it.

## 7. Answer to the completeness question

> *If we execute this tree completely, is there anything material between today and successful Broekman production go-live that is NOT represented?*

**Three things, and they are named rather than hidden:**

1. **Whatever the repository audit finds.** ~35% of this tree's shape depends on assumptions about a codebase nobody on this program has read. G04 and G06 in particular will change. This is `A-01` and it is the honest limit of any plan written before `BLK-01` clears.

2. **Phase 1B scope, deliberately excluded.** Road, rail and coastal activation; the canonical Movement abstraction; WhatsApp Business API; IndiGo IDG integration; E-Way Bill OCR. Represented as exclusions, not as tasks.

3. **Broekman's own internal change management.** Their staff stopping their CargoWise habits and adopting this. There are training tasks here, but organisational adoption is theirs to run and is not something SVaaN can put on a plan. `R-15` (the group CargoWise programme) is the visible edge of it.

Everything else material — including the accounts, certificates, legal documents, master data, approvals, store review and sign-offs that typically surface late — is in the tree with an owner and a gate.
