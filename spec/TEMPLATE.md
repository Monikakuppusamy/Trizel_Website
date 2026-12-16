# Contract Spec — TEMPLATE

> Copy this file to `spec/<node-name>.md`. One node, one spec. A node with no spec, or with
> criteria that cannot each be checked by a runnable test, does not enter Build — see the
> Delivery Line design (Scarlet repo, `platform/AUTONOMOUS_DELIVERY_LINE.md`, Station 0/1) for
> why this exists: nothing in this pipeline has ever known what a milestone was FOR, so "done"
> has meant only "a PR opened and the local gate passed." This file is what closes that gap for
> ONE piece of work, before any code is written against it.
>
> This spec and every criterion's test file are FROZEN once the node enters Build (see
> `lib/engine-builder/acceptance-spec.ts` and `scripts/engine/spec-gate-runner.ts` in the Scarlet
> Engine repo): a builder PR that edits either is refused, because a builder loosening its own
> acceptance bar proves nothing.

## The requirement, in the client's / founder's own words

> [Quote verbatim. If it is prose from a handoff doc, a call, a message — quote it exactly and
> cite where it came from. Do not paraphrase in this section; paraphrase belongs in the next one.]

## Our interpretation

[State plainly what you understood the requirement to mean, and how you resolved any ambiguity.
If you had to make a scoping call the requester didn't make explicitly, say so and say why.]

## Acceptance criteria

Each one a single falsifiable statement, with a runnable test that proves it. Not a description
of the feature — a claim that can be checked.

- **AC1** — [statement]. Test: `[repo-relative path]`.
- **AC2** — [statement]. Test: `[repo-relative path]`.

## Non-goals

[What this node deliberately does NOT cover, even if it's adjacent or was mentioned in the same
breath as the requirement. Naming a non-goal is not scope-cutting — it's what stops a reviewer,
or the builder itself, from silently assuming a harder adjacent case is covered when it isn't.]

## Golden journeys touched

[Which real, already-documented user/operator flows this node's change sits inside. Link to an
existing walkthrough/evidence doc if one exists rather than re-describing the flow.]

## Open questions

[Anything that blocks understanding the requirement well enough to build it. A node with an open
question here is not ready for Build regardless of whether its criteria happen to parse.]

## Verified against real code / real data (not assumed)

[What you actually read, ran, or observed to ground this spec — file paths, commands, live
system state, screenshots — and the date. A spec written from prose alone, without checking the
current code, is exactly the kind of claim this whole convention exists to stop making.]
