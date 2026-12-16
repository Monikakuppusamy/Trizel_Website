# TRIZEL_WORK_INVENTORY

**22 August 2026.** Every piece of existing work mapped to its NERV home, so nothing is recreated and nothing is lost. Statuses feed `data_status.py` (the truth layer) — this file is the narrative map.

## 1. SVaaN-produced work (this program, 18–22 Aug)

| Existing work | NERV home | Status | Evidence |
|---|---|---|---|
| Consolidated doc set `docs/00–11` | G01/G02 · M0–M2 | COMPLETE | 12 docs, single-home rule enforced |
| Readiness audit v2 (AMBER) | T-0200 (G02·M1) | COMPLETE | `docs/04` v2.0 |
| Isolation-column resolution | T-0203, T-0231, DEC-01 | COMPLETE | 416:0 grep + 82:0 runtime |
| Migration execution 493/498 | T-0202 (G02·M1) | COMPLETE | `/tmp/trizmig/results4.tsv`, 158 tables built |
| Schema blueprint 14 tables/5 migrations | T-0400..0404 (G04·M2) | COMPLETE | `docs/05 §6` |
| Mobile spike engine (1,540 lines) | T-1700..1707, T-1600..1602 (G16/G17·M6) | IN PROGRESS | spike git + RUN.md 68 steps, 12/12 scenarios |
| Sync-indicator + rejection screens | T-0303, T-0304 (G03) | IN PROGRESS | live in spike |
| Offline estimate re-baseline 90h→250-290h | T-1701 | COMPLETE | RUN.md analysis |
| NERV system (module catalog 61, requirements 78, tracker 276) | G26 meta | COMPLETE | `nerv/` generated set |
| Email drafts (brand book, schema dump, repo access) | T-0101 (G01) | COMPLETE (unsent — founder gate) | `email-drafts/` |

## 2. Platform work inherited from the Trizel/Malvin team

| Existing work | NERV home | Status | Note |
|---|---|---|---|
| Makerkit platform (34 pkgs, auth, tenancy, billing) | G04/G05 foundation | COMPLETE | reuse, do not touch |
| Rate cards (~130 components) + weight_breaks + charge templates | G06 | COMPLETE (extend) | largest reuse win confirmed |
| InAudit AP pipeline + `process-invoice` edge fn (Gemini) | out of Phase-1A scope | COMPLETE | do NOT couple AR to it (CONF-01) |
| Ocean shipment tracking | frozen per DEC-03 | COMPLETE | do not generalise in 1A |
| PO module (`ex_china` merchandise) | not reused | COMPLETE (wrong domain) | rename collision → `spend_authorisations` |
| CI/CD (8 workflows, branch promotion, backups) | G21/G24 | COMPLETE at Malvin · BLOCKED for us | D-GIT |
| `.planning/` GSD backlog + deferred items | G22/G26 intake | IN PROGRESS (theirs, paused 24 May) | adopt: Plans 50-15/50-16, password-recovery UAT, delete-user FK |
| build-workaround.sh (strict build fails) | G21 debt | BLOCKED/BROKEN | remediation task raised (critic) |
| Dashboard mock-data-on-error | G21 debt | BROKEN (by design choice) | remediation task raised |
| 2 × `.skip` migrations | G04 debt | BLOCKED/BROKEN | container-size FK unenforced |

## 3. Explicitly NOT recreated

Ocean tables · InAudit invoices table · Makerkit accounts/roles · rate-card engine · existing RLS helpers · CI pipelines. Any atomic task proposing to rebuild these is a defect in the register.
