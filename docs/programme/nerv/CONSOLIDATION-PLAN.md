# Consolidation pass · plan (founder-approved 23 Aug, to run when wave 5 lands)

Not more code. The deliverable is one evidence-backed document the founder can act from, plus the
merge and verification that make its numbers true.

## Sequence
1. Merge `lane/mobile-w4`, `lane/plt`, `lane/fin2`; resolve registry collisions (wave 2 and 3 each
   cost two); `tsc` clean; **one** clean-room run from empty on the fully merged tree.
2. Fold every landed atomic into `data_atomic.py`, regenerate, so the headline number is earned.
3. Write the document below.

## The document · TRIZEL_GO_LIVE_STATE.md
For each of the six go-live criteria in Malvin's proposal to Broekman:
- what exists, with a file path or a test count, never an adjective
- what a Broekman UAT could actually exercise on it **today**
- what it still needs, and **from whom**: SVaaN engineering, the founder, Nagi, or Broekman

Then three lists, each item naming its owner and what unblocks it:
- **D-GIT** (17 atomic tasks): no Trizel repository is reachable. Every commit-shaped task funnels here.
- **EXTERNAL** (12): store enrolment, D-U-N-S, verified sending domain, Supabase project.
- **CLIENT ANSWERS** (3 + the ASM set): Q-04/Q-05 the LR grain above all, which the schema was
  deliberately built not to guess.

Plus, stated plainly: what is demo scaffolding and must not be mistaken for product (the demo API,
`field_personas`, the seed), and what the invented supplier registrations gate
(`supplier.identifiers_verified`).

## Rule for writing it
Every claim carries its evidence or is marked as not-verified. The programme has three findings in
two days where the verification was not verifying (rule 12); this document is the last place to
repeat that.
