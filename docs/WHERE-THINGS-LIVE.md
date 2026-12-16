# Where things live

Four surfaces, one job each. Written down because "where does this go?" is the question that
quietly costs a delivery team a day a week, and because the answer has to be the same for everyone.

## The short version

| surface | it is the master for | it is NOT for |
|---|---|---|
| **this repository** | the code, the migrations, the ADRs, the programme documents | tracking who is doing what |
| **the task register** (`master-backlog-REASSIGNED-12oct.csv`) | **what** needs building, **why** it exists, who is accountable | progress, status, or anything you would type by hand |
| **GitHub Issues and the board** | **who** has picked work up and what state it is in | deciding what the work is |
| **the Trizel Delivery Shared Drive** | documents that are not code: client-supplied files, signed papers, decks | anything the register or the repo already holds |

## The rule that resolves every disagreement

**If two surfaces disagree, the register wins on what and why, and the repository wins on what the
code does.** Say so rather than editing the other one to match. A quiet edit hides the fact that two
people believed different things, which is the thing worth knowing.

## Status is derived, never typed

This is the part most teams get wrong, so it is worth being blunt.

**Do not type a status anywhere.** The register works out the state of a task from evidence: whether
a pull request exists, whether it merged, and whether a gate passed. A row that says COMPLETE with
no merge behind it renders as `CLAIMED DONE, NO EVIDENCE`, and that is the register being honest
rather than broken.

So the way to move a task forward is to **open a pull request that carries the task id in its
title** and says `Closes #<issue>`. The board follows. Nobody updates a spreadsheet.

## How to pick up work

1. Go to the board, filter to yourself, and look at the **Ready** column. Ready means nothing is in
   its way. Waiting means it depends on something unfinished, and the issue says what.
2. Read the issue. It carries the register id, who is accountable, who reviews, where the work
   lands, and what "done when" means.
3. **If the issue says Claude is building it, your job is different and it is not smaller.** You
   decide whether the result is right, in the product, against the "done when". A merged pull
   request is not the same as a working screen, and you are the person who can tell the difference.
4. If an issue carries `needs:human-step`, it is finished or buildable except for one thing only a
   person can do: an account, a credential, a device, or a judgement. Those are the highest-value
   items on the board because each one releases work that is otherwise done and waiting.

## What is not on these surfaces, and will not be

Some material is deliberately held by the founder: commercial baselines, pricing, partnership
documents, unsent correspondence, and the contents of `16_CEO_LANE`. `docs/programme/README.md`
lists exactly what was withheld from the programme package and why.

**A missing document is not an oversight.** If you need something on that list, ask the founder.

## One standing rule, and it has no exceptions

**Every communication to anyone outside SVaaN is sent by the founder.** Broekman, Malvin, vendors,
anyone. This includes replies that look purely technical, because a technical answer to a client is
still a commitment. Draft it, hand it to him, and he sends it.
