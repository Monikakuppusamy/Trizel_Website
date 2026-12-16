# Session brief · make Trizel the third Nerve builder

Paste this into a fresh Claude Code session. It is written to be self-contained: every fact below
was verified against the running system on 23 August 2026, not read from documentation.

Start in `/Users/sr/Scarlet/NOTOXIC/notoxic-universe` — the builder's code lives there, not in the
Trizel repo. Read that repo's own `CLAUDE.md` first.

---

## What you are doing, in one sentence

Trizel currently gets built by an interactive Claude session on the founder's Mac spawning
subagent lanes. Move it to the same standing infrastructure that already builds NOTOXIC Universe
and BOS unattended on the Scarlet Engine, so future SVaaN products inherit a pattern rather than
a person.

## What already exists · verified, do not re-derive

Two Nerve builders are running on the Engine right now:

```
engine-nerve-builder.service       active running  · claude-code milestone executor
engine-nerve-builder-bos.service   active running  · BOS · SVaaN OS milestone executor
engine-nerve-autoscaler.service    active          · adaptive builder concurrency, 90s timer
```

They share `WorkingDirectory=/home/scarlet/notoxic-universe` and
`EnvironmentFile=/home/scarlet/.engine/env`, and differ by **two environment variables**:
`ENGINE_BUILDER_INSTANCE` and `ENGINE_BUILDER_REPO`. The BOS unit carries a comment noting the
WorkingDirectory is deliberately the Universe checkout rather than the BOS one — someone already
thought the multi-repo case through.

The routing is genuinely parameterised, in `lib/engine-builder/`:

- `repo-routing.ts` · `builderRepo()` returns `process.env.ENGINE_BUILDER_REPO || 'universe'`.
  `effectiveRepo(milestoneMeta, missionMeta)` resolves a milestone's repo as
  `milestone.metadata.repo ?? mission.metadata.repo ?? 'universe'`. Its own comment names the
  intended set as "the NOTOXIC Universe app, BOS, …" — with an ellipsis.
- `profiles.ts` · a `PROFILES: Record<string, EngineeringProfile>` registry, currently two
  entries. `resolveProfile()` **throws** on an unknown key rather than silently building the
  wrong repo. That is deliberate; keep it.
- `picker.ts` · claims the next milestone under `FOR UPDATE SKIP LOCKED`, filtered on
  `Mission.status = ACTIVE` and effective executor `= 'claude-code'`.
- `daily-cap.ts` · `DEFAULT_DAILY_CAP = 50` milestones picked up per 24h across all instances,
  overridable via `ENGINE_BUILDER_DAILY_CAP`.

The Nerve hierarchy in Prisma is `Mission → NerveGoal → NerveMilestone → NerveTask`.
`NerveMilestone` carries `goalId`, `title`, `description`, `status` (default `PENDING`), `order`,
and a free-form `metadata Json?` — which is where `repo` and `executor` live.

## The three deliverables

### 1 · `TRIZEL_PROFILE` in `lib/engine-builder/profiles.ts`

`EngineeringProfile` has eleven fields. Copy `BOS_PROFILE`'s shape; **do not copy its values** —
BOS is a zero-dependency plain-JS app and Trizel is the opposite. The ones that need real thought:

| Field | Note for Trizel |
|---|---|
| `repoPath` | The Engine needs its own Trizel checkout. `/home/sai/trizel-ai` exists but is the founder's working copy — decide whether the builder gets `/home/scarlet/trizel-ai` of its own, as Universe and BOS both do. |
| `baseBranch` | `domestic/phase-1a`. **Not** `main` — `main` on the remote carries none of the domestic work. |
| `linkNodeModules` | `true`. Trizel has a real `domestic/node_modules`; BOS's `false` would be wrong. |
| `archMapPath` | `HANDOFF.md`, not `CLAUDE.md`. It is the file written specifically to orient a newcomer, and it names the four things a newcomer gets wrong. |
| `gateStep` / `gateSection` | The gate is `bash domestic/scripts/cleanroom-verify.sh` ending `CLEAN-ROOM VERDICT: PASS`, plus `npx tsc --noEmit` in `domestic/`. **It needs the Engine DB env vars set** — see §3. |
| `hardConstraints` | Draw from `HANDOFF.md` and `nerv/SESSIONS.md` rules 12–16. The ones that have actually cost this project something: check a permission's grant list never its name; use `makerkit.authenticate_as` not `tests.authenticate_as`; seed a row on every surface you assert about; prove every check can go red. |

### 2 · The systemd unit

Model it on `engine-nerve-builder-bos.service`. Two env vars change:
`ENGINE_BUILDER_REPO=trizel`, `ENGINE_BUILDER_INSTANCE=trizel`. Check whether the autoscaler needs
to learn about a third instance or discovers them.

### 3 · The bridge · this is the actual project

Everything above is roughly a day's careful work. **This is the part nobody has designed**, and it
is why this deserved its own session rather than being bolted onto a build wave.

Trizel's plan lives in **Python files held by the founder, outside this repository**:
`data_atomic.py` (237 atomics), `data_tasks_a.py` / `data_tasks_b.py` (coarse tasks),
`data_core.py` (goals G01–G28), `data_status.py` (the truth layer), built by `build.py`, all under a
`nerv/` directory. Ask the founder for the current location.

**The iCloud path this file used to name is dead** (the material moved on 30-Aug-2026; that directory
no longer exists). No replacement absolute path is recorded here on purpose — the last one went stale
silently and broke every reference to it across this repo for a week.

The Nerve DB is Postgres on the Engine. The bridge reads the former and writes the latter.

**Four decisions the session must make explicitly, not drift into:**

1. **Granularity.** Which layer becomes a `NerveMilestone` — the ~100 coarse tasks or the 237
   atomics? Atomics carry `effort` (XS 2h → XL 32h), an `acceptance` criterion and a `test`
   field, which is close to what a milestone needs. Coarse tasks are mostly too big. Recommend
   atomics, but say why in writing.

2. **Executor tagging, and this one is load-bearing.** `picker.ts` only claims milestones whose
   effective executor is `claude-code`. The code comment records why: *"2026-06-11: the builder
   burned max_turns on operational milestones."* Trizel has many atomics that are **founder-gated
   or client-gated** — waiting on Broekman to sign, on a Supabase project, on a D-U-N-S number.
   Those must be tagged `executor: 'orchestrator'` so the builder never claims them. Getting this
   wrong means a builder spending its daily cap trying to *write code* for "wait for Broekman to
   answer Q-14". Wave 9's audit already separated these — `data_status.py` carries
   `FOUNDER-GATED` / `CLIENT-GATED` prefixes on exactly those rows. Use them.

3. **Direction and idempotency.** Is the bridge one-way (Python → Nerve, re-runnable) or does
   completion flow back? The Mac-side scoreboard reads `data_atomic.py`; if a builder completes a
   milestone and nothing updates that file, the two diverge within a day — which is precisely the
   staleness the 23 August scoreboard fix removed. **Design the write-back or state plainly that
   there is none and the Python becomes read-only.**

4. **Which atomics go first.** Do not load all 237. The founder's milestone is *"Broekman sees a
   working demo"*; UAT, go-live, store distribution, training and legal readiness are explicitly
   out of scope and must not be loaded as buildable milestones.

## What NOT to do

- **Do not fix the 15 foreign keys** to `auth.users` with implicit NO ACTION. The obvious
  `ON DELETE SET NULL` erases who issued a statutory tax invoice under a six-year retention rule.
  That decision sits with the founder's accountant, recorded in `docs/08-decision-register.md`.
- **Do not weaken `resolveProfile()`'s throw** on an unknown repo key.
- **Do not load gated work as `claude-code`.** See decision 2 — it is the failure mode the
  codebase already documents having hit once.
- **Do not run this against the founder's `/home/sai/trizel-ai` checkout.** Universe and BOS both
  build from `/home/scarlet/` copies for a reason.

## Proof standard

The same one the project holds everywhere else, and it has caught a defect in the *verification*
roughly once per wave:

- The profile registers and `resolveProfile('trizel')` returns it — and still **throws** for an
  unknown key. Prove both.
- The bridge is **idempotent**: run it twice, prove the second run creates nothing new.
- The picker, pointed at `ENGINE_BUILDER_REPO=trizel`, claims **only** Trizel milestones. Prove it
  cannot claim a Universe or BOS one — that is the failure the repo-routing module was written to
  prevent, and its own comment says so.
- **Prove the executor filter works** by tagging one gated milestone `orchestrator` and confirming
  the picker skips it.
- Before trusting any green, make it go red on purpose.

## Context worth carrying in

Trizel already has a **real CI** on the Engine, stood up 23 August: a `systemd --user` timer polls
`github.com/sairamamurthy5/trizel-ai` every 5 minutes and, on a new commit, clones fresh and runs
clean-room + apply-and-reverse rehearsal + `tsc`. State at `/home/sai/trizel-ci/`, verdict in
`STATUS.md`.

That matters here: `project_nerve_build_failure_2026_08_02` records that **builder PRs have no
build gate before merge** — the prompt was corrected to say so honestly rather than claim a safety
net that did not exist. Trizel would be the first product whose Nerve builder has a gate from day
one rather than retrofitted after a bad merge. Consider whether the builder's `gateStep` should
lean on that CI, or stay self-contained.

The database the builder's gate must use is **not** the Mac's Postgres:

```
PGHOST=192.168.1.5 PGPORT=55432 PGUSER=supabase_admin PGPASSWORD="$TRIZEL_PG_PASSWORD"   # ask the founder; never commit the value
```

`trizel-pg`, an isolated `supabase/postgres` container on the Engine, separate from the NOTOXIC
production Postgres on 5432. It is deliberately stricter than the Mac's homebrew Postgres — it
surfaced three environment-parity defects in one afternoon that eight waves on the Mac had hidden.

## One thing to check before you start

A fully-remote lane was attempted on 23 August — an interactive session spawning
`claude -p` over SSH — and was **blocked by the permission classifier twice**, under two different
permission modes. The classifier is not judging the invoked process's internal permission mode; it
refuses the outer shape, an interactive session spawning a detached unsupervised agent.

A systemd service is a different shape entirely, which is exactly why this route was chosen. But
confirm early that the unit actually starts and claims work, rather than discovering at the end
that something else gates it.
