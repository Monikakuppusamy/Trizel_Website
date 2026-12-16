<!--
Base every pull request on `domestic/phase-1a`. It is the only integration branch: `main`,
`develop` and `qa` do NOT exist in this repository, so any instruction that routes through them
cannot be followed.

Branch naming in use: `feat/`, `fix/`, `docs/`, `chore/`. Carry the task id in the branch name,
in every commit subject, and in the pull request title, because the squash subject is permanent
and a wrong id cannot be corrected afterwards.

If this pull request finishes only PART of a task, write `(part of TRZ-123)` in the title and in
each commit subject, not `(TRZ-123)`, and link the issue with `Refs #<issue>`, never `Closes`. The
register records a merged pull request carrying a bare task id as that task's evidence, and
`Closes` shuts the issue, so one partial merge would mark the whole task done. One id per marker:
`(part of TRZ-123) (part of TRZ-124)`, never `(part of TRZ-123, TRZ-124)`. The pull request that
completes the task carries the plain id and `Closes #<issue>`.

Nothing here is enforced by a machine. The organisation is on the GitHub Free plan, so branch
protection and rulesets are refused and no check can be made required. You are the gate.
-->


## What & why

<!-- What does this change do, and why? Link any issue. -->

## Type of change

- [ ] Feature
- [ ] Fix
- [ ] Refactor / chore
- [ ] Docs only

## How it was tested

<!-- Commands run, scenarios covered, screenshots if UI. -->

- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test` (and/or e2e where relevant)
- [ ] For any UI, email or document change: `node packages/design-tokens/scripts/check-design-tokens.mjs` passes, and before and after screenshots are attached (docs/design-system/DESIGN_SYSTEM.md)

**No CI run will do any of the above for you.** `workflow.yml`, which used to run typecheck, lint
and the secret scan, is disabled, and the only live pull-request check is an evidence-count script.
A pull request with no red marks is not a pull request that was checked.

The project's own definition of done asks for two more things, and these are the ones a reviewer
will look for:

- [ ] `domestic/scripts/cleanroom-verify.sh` ends in `CLEAN-ROOM VERDICT: PASS`, or I have said
      which lines were already red before my change
- [ ] `npx tsc --noEmit` is clean, or no worse than the base
- [ ] For an `apps/web` slice: `domestic/scripts/check-slice-pattern.py '<my slice>'` exits 0
      (ADR-019 section 9.2)

## Documentation

Docs live in [`/docs`](../docs/README.md) and change **in the same PR as the code**. Rule: when a
**feature is implemented** or a **bug fix changes documented behaviour**, update the affected `.md`.

- [ ] This PR **implements a feature** or changes a **workflow, permission, table/migration, cron, or
      integration**, and the relevant doc in `/docs` is updated (or N/A).
- [ ] This PR **fixes a bug** that changes documented behaviour, and the doc reflects the new behaviour
      (or N/A).
- [ ] If I changed a **convention, command, path, pattern, or dependency version**, I updated the
      relevant `CLAUDE.md` / `AGENTS.md`.
- [ ] I updated the affected doc's **"Last reviewed"** date.
- [ ] Routing: new/changed **feature** → `business/`; **route/endpoint** → `application/02-api-reference.md`;
      **schema** → `database/01-data-model.md`; **env/cron/deploy** → `infra/01-devops.md`.

## Notes for reviewers

<!-- Anything reviewers should focus on, risks, follow-ups. -->
