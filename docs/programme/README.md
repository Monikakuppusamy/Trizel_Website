# Programme documents

The planning package behind Phase 1A, published for the delivery team on 15 October 2026 under
TRZ-006. Until now these lived only on the founder's machine, which is why the source index marked
them founder-held: the team could read the code but not the reasoning behind it.

**These are historical.** They record what was known and decided between 18 August and 15 September
2026. Where they disagree with the task register at
`05_DEVELOPMENT/master-backlog-REASSIGNED-12oct.csv`, **the register is right**, and say so rather
than editing these files. Where they disagree with the code, the code is right.

## What is here

| | |
|---|---|
| `01-requirement-baseline.md` | SVaaN's requirement consolidation. Note the D-2 conflict in section 13.1 |
| `03-current-state.md` · `04-readiness-and-gaps.md` | what the platform was on 18 to 19 August, and what was missing |
| `05-domain-and-data-architecture.md` | the domain and data model, and where reuse was possible |
| `06-platform-architecture.md` · `07-mobile-and-offline-architecture.md` | the two architectures |
| `10-mobile-build-spec.md` · `11-pre-build-package.md` | the field app spec and the pre-build package |
| `12-workshop-capture-sheet.md` | the template for Broekman's workshop answers, still unused |
| `14-demo-assumptions.md` | ASM-01 to ASM-11, each with the point at which it must be swapped for a real answer |
| `16-go-live-state.md` | the six go-live criteria and what blocked each on 23 August |
| `18-founder-decisions.md` | D-1 vendor categories, D-2 GST place of supply, D-3 role hierarchy |
| `nerv/` | the NERV plan views: 276 programme items and 240 atomics, with the scoreboard and allocation |

Two documents are partial extracts and say so in their own first lines:

- **`09-delivery-plan-RISKS-ONLY.md`** carries the risk register and nothing else.
- **`15-proposal-alignment-SCOPE-ONLY.md`** carries the scope matrix and the reverse check.

## What is deliberately not here

This matters more than the list above, because a missing document looks like an oversight and these
are not.

| | why |
|---|---|
| `02-commercial-baseline.md` | commercial. The founder holds it |
| `08-decision-register.md` | its technical rows are useful and its commercial rows are not shareable. Splitting it is a separate decision, not an omission |
| `13-scope-recut-annex.md` | scope re-cut against estimate, so commercial |
| `09` timeline and cut lines | they bear on delivery commitments |
| `15` sections C, D and E | they carry the per-LR overflow rate and the subscription placeholders |
| `nerv/SESSIONS.md` | **the source index records that it held a credential.** A scan on 15 October found none, which may mean it was removed or may mean the scan missed the shape. It is excluded either way: it is not a plan view, and excluding it costs nothing |
| `17-uat-script.md` | not missing. It is already in this repository at `docs/17-uat-script.md` |
| partnership documents, `email-drafts/` | commercial and unsent |

**If you need something on that list, ask the founder.** Do not reconstruct it from fragments, and do
not assume its absence means it does not exist.

## One standing rule

Every external communication, to Broekman, to Malvin or to anyone outside SVaaN, is sent by the
founder. These documents contain client-facing analysis; none of it goes to a client except through
him.
