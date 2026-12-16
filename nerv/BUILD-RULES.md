# Build rules 11-16 · lessons the parallel-lane waves paid for

**Committed 2026-09-06.** These six rules were written during the 22-23 August parallel-lane build
waves and have been cited ever since by `domestic/docs/CLEANROOM.md`, `scripts/scan-secrets.sh`,
`HANDOFF.md` and by the acceptance criteria of several NERV milestones. Until now they lived only in
a session log on the founder's machine, so every one of those references pointed at a file the
repository does not contain, and the milestones depending on them could not be started.

This file is an **extract, not the full log.** It contains rules 11-16 verbatim and nothing else.
The full session log also carries wave-by-wave history, kickoff prompts, rules 1-10 and 17-19, and
environment specifics including a database credential, which is why it is not committed wholesale.
It remains founder-held.

Rule 16's table below is the authoritative "five instances" that `AT-DECC-014`'s acceptance names.
Note that `HANDOFF.md` §3 restates the same census as six; the five recorded here are the original.

Two rules outside this range are also referenced by committed files: `CLEANROOM.md` cites rules 5
and 14. Rule 14 is included below. Rule 5 is not, and is a candidate for a follow-up extract.

---

## Rule 11 · a test suite owns its fixtures, and the runner must not decide the result (23 Aug)
Three suites passed only because vitest interleaved them. Run them in a different order and they
failed deterministically. The sweep that closed it is the method worth copying: classify every suite
by whether it can commit shared state, VERIFY the ones that claim to roll back actually do, then run
the committing ones in REVERSE order and see what breaks. It found an instance nobody had predicted,
the family mirrored: a suite that READ state another suite produced. So:
- A suite creates the fixtures it mutates, or mutates only fixtures it is recorded as owning
  (`LR MUTATION OWNERSHIP` in `scripts/seed-demo.sql`, beside the three allocation registries).
- Suites that commit shared state run serially in the clean-room (`--no-file-parallelism`). A
  deterministic order means the next collision fails in the clean-room instead of passing by luck.
- "It passes" is not the claim. "It passes in any order, on a fresh database" is the claim.

## Rule 12 · check that the check works (23 Aug)
Three separate findings in two days had one shape: **the thing doing the verifying was not verifying.**
- `cleanroom-verify.sh` read the Supabase shim from `/tmp`, a path no repository produced, so
  "reproduces from an empty database" was true only on this machine.
- The pgTAP step counted `ok` lines. A suite that died after two of nine assertions reported
  `ok=2 not-ok=0` and passed. pgTAP itself was printing the plan mismatch; nothing read it.
- `tsc` exited 194 with completely empty output because `node_modules` was a symlink to itself.
  Empty output plus a non-zero exit is never a pass.
So, before trusting any green: **make it go red on purpose.** Inject a deliberate error, confirm the
check fails and names why, then remove it. A verification you have never seen fail is a decoration.
Corollaries: a verification script may only read inputs that are in the repository; check exit status,
not output shape; and when a tool prints a warning nobody reads, that is the same defect one level up.


## Rule 13 · lanes share one scratchpad, so lane files need lane-unique names (23 Aug, wave 7)

Four wave-7 lanes ran as parallel agents in one session and therefore shared **one scratchpad
directory**. TRZ-GST wrote a helper called `run-cleanroom.sh` there. TRZ-CFG wrote its own file of
the same name over it. A subsequent run then reported **CFG's result into GST's log**: 48 domestic
migrations and a `cfg_tenant_settings.test.sql` that does not exist in GST's worktree.

GST caught it only because the migration count did not match its own tree. Nothing else would have.
A lane reading another lane's green is worse than a lane reading nothing, because it looks like
evidence.

- Prefix every scratchpad file with the lane: `gst-cleanroom.sh`, not `run-cleanroom.sh`.
- Before recording any measurement, check it came from YOUR worktree. The tell is a count or a
  filename that does not exist where you are standing.
- This is an orchestration defect, not a lane defect. The brief should say it; from wave 8 it does.

## Rule 14 · a headline count in a script is a claim that goes stale (23 Aug, wave 7)

`cleanroom-verify.sh` printed "542 migrations ... expect 493 platform + 44 domestic" and
`apply-reverse-rehearsal.sh` said "the 44 apply, reverse and re-apply" while the *measured* lines
beside them were computed correctly. Every wave that adds a migration makes those sentences false,
and a reader trusts the sentence over the arithmetic. TRZ-VEN made both derive from the directory.
Any number in a message a human reads must be computed at the moment it is printed.


## Rule 15 · lanes share the browser too, and harness ports were never allocated (23 Aug, wave 8)

Rule 13 said lanes share a scratchpad. Wave 8 found the same problem two more times, and both are
orchestration defects rather than lane defects.

- **The Playwright browser is shared.** TRZ-FLT was mid-capture when another lane drove the same
  browser and the active tab flipped under it. It retook its evidence in a dedicated headless
  chromium. Any lane taking screenshots must launch its own browser instance, not reuse the
  shared one.
- **Harness ports are not allocated.** Rule 4 gives each lane a demo-API port and says nothing
  about the vite harness. `vite.admin.config.ts` hardcodes 5276, and in wave 8 THREE lanes rendered
  admin screens; 5277 and 5286 were taken by the time the third looked. From wave 9 the lane table
  carries a harness port beside the API port.
- **The 8 GB Mac is a real limit, not a caution.** One wave-8 clean-room FAIL was the demo API
  being killed mid-suite with swap at 4.8 GB of 6 GB while another lane's vite harness ran. It was
  not a code failure and it cost a full re-run to establish that. Four lanes is the ceiling, and
  the mkdir lock around clean-room runs is not optional.

## Rule 16 · check the gate's grant list, never its name (23 Aug, waves 7 and 8)

Five instances in two waves, found by five lanes none of which were looking for it:

| Lane | Gate | Held by |
|---|---|---|
| VEN | `vendors.view` on the cost gates | customer, member, three `shipper_*` |
| CFG | `settings.manage` on tenant settings | ten roles incl. `vendor`, `subcontractor` |
| ROL | `members.manage` etc. | `shipper_account_manager` holds all three |
| FLT | `drivers` had NO gate at all | any member could INSERT/UPDATE/DELETE the fleet |
| CUS | `settings.manage` reached customer writes | `lsp_operations_manager` could rename customers |

Before gating anything on a permission, run the census: how many roles hold it, and is any of
them outside the operator. TRZ-FLT is the model — it compared four candidates in a table and
chose the only one whose holders were all internal, and put the table in the migration.

