# TRIZEL EXECUTIVE CONTROL

**Generated 2026-08-31 · single source: nerv/data_*.py · regenerate: `python3 build.py .`**

## MISSION — TRIZEL x BROEKMAN — PRODUCTION DELIVERY

| Metric | Value |
|---|---|
| **Completion (count)** | **45.9%** (104+132 done of 274+240) |
| **Completion (effort-weighted)** | **47.5%** of 3,173 h |
| NERV items | 274 coarse ({'TASK': 99, 'SUBTASK': 108, 'MICROTASK': 52, 'NANOTASK': 9, 'ATOMIC': 6}) + **240 atomic** |
| Ready now | 51 atomic (222 h) + 0 coarse |
| Blocked | 20 atomic + 26 coarse |
| Current milestone | M1 done (audit) · M2 nearly (5/7 ADRs pending sign-off) · M6 half-proven (spike) |
| Sessions designed | 9 (3 startable pre-D-GIT) |

## Human decisions on the table

| # | Decision | Owner |
|---|---|---|
| 1 | NEW — Repo hosting: export has no .git. Options: (a) real clone+access from Nagi (target), (b) SVaaN-hosted private git of the export with Nagi's written consent (interim), (c) no git = no autonomous build. RECOMMEND (b) now + (a) in parallel. Waiting costs: every TRZ-* code session on the platform | Founder+Nagi |
| 2 | Broekman domain workshop (Q-04..Q-12) — first node of the critical path | Founder→Broekman |
| 3 | Rotate LIVE Gemini key — minutes of work, founder holds the Google account | Founder |
| 4 | Resolve duplicate schema generation — hours, engineering | Engineering |
| 5 | Device/MDM + store distribution — one email to Broekman IT | Founder→Broekman IT |
| 6 | Signed scope + strike 414h Java line + investment table | Founder+Nagi |

## Next 10 atomic tasks

| ID | Session | Action |
|---|---|---|
| `AT-WEBQ-006` | TRZ-DB | Write the pgTAP cross-tenant test pack for the 14 new blueprint tables (bookings, master_s |
| `AT-DEV-021` | TRZ-DB | Give the apply-and-reverse rehearsal a production-like dataset. apply-reverse-rehearsal.sh |
| `AT-DECA-015` | TRZ-DB | Model insurance on the LR: one migration in the dom098+ range adding the insurance fields  |
| `AT-DECC-023` | TRZ-DB | Give the reverse tooling a per-file mode: extend generate-reverse.py to emit one reverse p |
| `AT-SVC-015` | TRZ-DB | Put a byte ceiling on lr_documents.bytes. Verified: no octet_length or size CHECK exists i |
| `AT-COM-005` | TRZ-BE-OPS | Implement vendor CRUD API enforcing vendors.manage, including category assignment and vali |
| `AT-DECA-008` | TRZ-MOBILE | Bring the field app under the programme's version control: move /Users/sr/projects/trizel- |
| `AT-DECC-007` | TRZ-MOBILE | Write the stance for scenario 11 (device wiped with photos queued), which the spike's own  |
| `AT-DECA-005` | TRZ-MOBILE | Build the pending queue view in the field app: a list of the QUEUED commands with each ite |
| `AT-DECA-006` | TRZ-MOBILE | Show the entity's CURRENT server state on the rejected-command screen beside what was atte |

## Sessions

| Session | Role | Goals | Needs repo git? |
|---|---|---|---|
| TRZ-DB | Database Engineer | G04 | YES — gated D-GIT |
| TRZ-BE-OPS | Backend Lead | G07,G08,G09,G10 | YES — gated D-GIT |
| TRZ-BE-FIN | Backend Lead | G06,G11,G12 | YES — gated D-GIT |
| TRZ-FE | Frontend Lead | G03,G14 | YES — gated D-GIT |
| TRZ-MOBILE | Mobile Lead | G16,G17 | no — can start |
| TRZ-SVC | Backend Lead | G13,G15 | YES — gated D-GIT |
| TRZ-QA | QA Lead | G22 | YES — gated D-GIT |
| TRZ-DEVOPS | DevOps | G21,G24 | no — can start |
| TRZ-DOCS | Program Director | G01,G26 | no — can start |

## Top 5 risks (from register)

- **R-01** No repository access — planning against a system nobody has read
- **R-02** Offline sync underestimated — 90h costed vs ~300h independent estimate
- **R-03** October at full scope not achievable on measured velocity
- **R-04** Store review external queue blocks go-live
- **R-05** Shipment domain mismatch — ocean model vs domestic MAWB/LR