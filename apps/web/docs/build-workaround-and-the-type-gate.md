# What the build workaround actually masks

**23 August 2026 · TRZ-HYG lane · measured, not inferred**

Extends `domestic/docs/AT-CRIT-013-tsc-baseline.md` (22 Aug), which measured
`tsc` clean but left "what does `build-workaround.sh` hide?" open. This adds
the piece that document did not have.

## Measured today

| | Result |
|---|---|
| `apps/web` · `tsc --noEmit`, its own strict config | **exit 0, zero output, zero `error TS`** |
| Same command at `--max-old-space-size=2048` | **exit 134, 124 lines of output, zero `error TS`** · `FATAL ERROR: Ineffective mark-compacts near heap limit` |
| Proved able to fail | probes planted in one **new** file and one **changed** file; `exit 2`, both named:<br>`app/home/[account]/_lib/server/dashboard-queries.ts(130,14): error TS2322`<br>`lib/query-result.ts(54,14): error TS2322` |

Two things follow. The zero is a real zero, and it covers files added by this
lane, not only files that were already there. And **2 GB is not enough**: the
2048 run is the exact false negative SESSIONS.md rule 12 warns about, because
a reader who checks only the error count sees "0 errors" from a run that
never finished. Check the exit status. 4096 MB was sufficient today; the
earlier measurement used 6144.

```bash
cd apps/web
NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/tsc --noEmit --pretty false
```

## There are three "workarounds", and only one of them is real

**1. `next.config.mjs:76` · the real one, permanent and unconditional**

```js
/** We already do linting and typechecking as separate tasks in CI */
typescript: { ignoreBuildErrors: true },
```

`next build` cannot fail on a type error. Not on a developer's machine, not
on Vercel, not ever, regardless of the two scripts below. This line is the
whole answer to "how does a failing build exit 0", and the previous
investigation did not name it.

**2. `build-workaround.sh` · mostly theatre**

It writes `apps/web/tsconfig.build.json` with `strict:false` and
`noUncheckedIndexedAccess:false`, then runs the build. **Nothing reads that
file.** `next build` resolves `tsconfig.json`, not `tsconfig.build.json`, so
the relaxed settings never take effect. Its only real effect is the `sed` that
rewrites `"build": "next build"` to `"next build || true"`. Nothing in the
repository invokes the script.

**3. `apps/web/package.json` · `"build:prod": "next build || echo 'Build completed with warnings'"`**

Exits 0 whatever happens. Referenced only by `docs/legacy/DEPLOYMENT_GUIDE.md`.
CI does not use it; the CI build step is `pnpm --filter web build:test`, which
is a plain `next build`.

## So what is actually masked

**For types, today: nothing.** `tsc` is clean, so `ignoreBuildErrors` is
hiding no existing error. The prior document's guess that the failure lives
"in the rest of `next build`" was not settled here either: reproducing a real
`next build` needs more headroom than an 8 GB Mac running three lanes has, and
that measurement belongs on the Engine.

What the flag does is remove the gate rather than the errors. The day a type
error lands, this is the sequence:

1. `next build` succeeds, because `ignoreBuildErrors: true`.
2. `deploy.yml` triggers on push to `main`, `qa` or `develop` and runs
   `vercel deploy` directly. Its `deploy` job has **no `needs:`**, so it does
   not wait for anything.
3. `workflow.yml` runs `pnpm run typecheck` in a separate `typescript` job on
   the same push. It would go red. **It does not block the deploy**, because
   the two workflows are independent and nothing declares the typecheck a
   required check in this repository. Branch protection is a GitHub setting,
   not a file, so whether it is required cannot be answered from the
   repository at all.
4. `vercel.json` sets `git.deploymentEnabled` false for `main`, `qa` and
   `develop`, so `deploy.yml` is the only deploy path. It is also therefore
   the only place a gate could go.

The comment on line 76 is true about intent and unverified about effect. The
typecheck exists; whether it can stop a deploy does not follow from anything
in this repository.

One more nuance: the root script is `turbo typecheck --affected`, so the
typecheck runs only for packages Turbo considers affected by the diff.

## The cheapest thing to do next

`tsc --noEmit` passes today, so it can be adopted as a gate immediately with
no remediation backlog. Concretely, and in order of cost:

1. Add `pnpm --filter web typecheck` as a step in `deploy.yml` before
   `vercel deploy`, or make the `deploy` job `needs:` the `typescript` job.
   This is the one that actually stops a bad deploy.
2. Delete `build-workaround.sh` (it does not do what its name says) and the
   `build:prod` script (it swallows the exit code).
3. Keep `ignoreBuildErrors: true` only for as long as step 1 is in place. It
   is defensible with a real gate in front of it and indefensible without one.

## Adopted — 23 August 2026

Steps 1 and 2 are done.

**1. The gate is in `deploy.yml`.** A `typecheck` job runs
`pnpm --filter web typecheck` and the `deploy` job declares `needs: typecheck`.
Both suggested shapes are satisfied at once: it lives in `deploy.yml` (so no
cross-workflow orchestration is needed — `needs:` only works between jobs in
one file, which is why pointing `deploy` at `workflow.yml`'s `typescript` job
was never actually possible), and it is a `needs:` edge rather than a step, so
the gate is its own named check and runs *before* the environment-approval
prompt on the `deploy` job.

Three details that are load-bearing:

- `NODE_OPTIONS=--max-old-space-size=4096`, for the reason measured above. At
  2048 tsc exits 134 with zero `error TS` lines. GitHub Actions fails a step on
  any non-zero exit, so the crash is caught — but do not lower the value, and
  do not "verify" this gate by counting error lines.
- `pnpm --filter web typecheck`, **not** the root `pnpm run typecheck`. The
  root script is `turbo typecheck --affected`, which can skip `apps/web`
  entirely when Turbo does not consider it affected. A gate has to be
  unconditional.
- The gate applies to `workflow_dispatch` too, so a manual deploy of a red
  branch is blocked as well. There is deliberately **no bypass input** — add
  one only as a considered decision, not as a convenience.

The gate command itself was re-verified on this branch, on a fresh
`pnpm install`, before the gate was wired up — checking the *command*, not just
`tsc`:

| | Result |
|---|---|
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter web typecheck` | **exit 0**, zero `error TS` |
| Same, with a probe planted at `lib/__type-gate-probe.ts` | **exit 2**, `error TS2322` named, and pnpm propagated it (`ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL … Exit status 2`) |

The second row is the one that matters: it proves the *whole* path fails, not
only `tsc`. A `pnpm --filter` wrapper that swallowed the child's exit status
would have produced a permanently green gate. Probe removed after the run.
The workflow file also passes `actionlint`.

**2a. `build-workaround.sh` is deleted.** Nothing referenced it.

**2b. `build:prod` was de-swallowed, not deleted.** It is now plain
`next build`. Deleting it outright was rejected because
`docs/legacy/DEPLOYMENT_GUIDE.md` §"Temporary TypeScript Fix" tells the reader
to override the **Vercel dashboard** Build Command to `pnpm build:prod` — and
a dashboard setting cannot be read from this repository, so whether that
override is live is unknowable here. Removing the `|| echo` kills the defect
(the swallowed exit code) under either state; deleting the script would break
deploys under one of them.

> **Open, and worth one click:** if that dashboard override *is* set, then
> Vercel's build currently swallows non-type build failures too, which is a
> second hole downstream of this gate. Check Vercel → Project → Settings →
> Build & Development Settings. If Build Command is `pnpm build:prod`, reset it
> to the default; `build:prod` can then be deleted outright.

**3 still stands.** `ignoreBuildErrors: true` is now defensible, because there
is a real gate in front of it. It stops being defensible the moment that gate
is removed.
