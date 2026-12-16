# Getting Started (Developer Onboarding)

Everything a new developer needs to get productive on Trizel: set up, run it, learn the layout, and
ship a first change. Read this alongside the [documentation index](./README.md).

**Last reviewed:** 2026-10-18

---

## 1. Prerequisites

- **Node.js** — the version pinned in [`.nvmrc`](../.nvmrc) (use `nvm use`).
- **pnpm** — the package manager (this is a pnpm workspace / Turborepo monorepo).
- **Docker** — only for local Supabase (`supabase start` runs Postgres/Auth/Storage in containers).
- Access to the team's `.env` values (Supabase keys, Gemini, Resend, etc. — see
  [Infra / DevOps §5](./infra/01-devops.md#5-integrations--their-environment-variables)).

---

## 2. Set up & run

```bash
pnpm install                 # install all workspace deps
pnpm supabase:web:start      # start local Supabase (Docker)
pnpm supabase:web:typegen    # generate database.types.ts from the schema
pnpm dev                     # start all apps (web :3000, dev-tool :3010)
# or just the web app:
pnpm --filter web dev
```

> ⚠️ **Never run `pnpm supabase:web:reset` or any DB reset** — it destroys all local data.

Copy env values into the web app's `.env` (ask a teammate — secrets aren't committed). Feature flags are
`NEXT_PUBLIC_*` env vars validated at build time; see
[`config/feature-flags.config.ts`](../apps/web/config/feature-flags.config.ts).

---

## 3. Learn the layout (read in this order)

1. [Application architecture](./application/01-architecture.md) — the monolith, the per-feature folder
   convention (`_components` / `_lib` / `_lib/server`), and the request lifecycle. **Start here.**
2. [Accounts & RBAC](./business/01-accounts-rbac.md) — account types, relationships, roles — everything
   else assumes this.
3. The pillar you're working on: [Rate cards](./business/02-rate-cards.md),
   [Invoice audit](./business/03-invoice-audit.md), or [Shipments & PO](./business/04-shipments-po.md).
4. [Data model](./database/01-data-model.md) — and remember: **`supabase/migrations/` is the source of
   truth**, not `schemas/`.
5. [Glossary](./reference/glossary.md) — the freight terms will be unfamiliar; keep it handy.

---

## 4. Conventions you must follow

- **Mutations** go through `enhanceAction` (Zod + auth), in `_lib/server/*-actions.ts`.
- **API endpoints** go through `enhanceRouteHandler`, in `app/api/**`.
- **Reads** use `getSupabaseServerClient()` in Server Components — **RLS is the authorization layer**, so
  don't add manual access checks with the standard client. The admin client bypasses RLS — validate
  manually and use it only in crons/webhooks/admin.
- **UI** uses `@kit/ui` components; conditional rendering via `<If>`; text via `<Trans>`. **Dark mode
  only** — use semantic Tailwind classes (`bg-background`, `text-muted-foreground`).
- **Never pass server env vars or secrets to Client Components** (only `NEXT_PUBLIC_*` is client-safe).
- Full pattern detail: [Application architecture §8](./application/01-architecture.md#8-key-patterns--where-they-live).

---

## 5. Database changes

```bash
pnpm --filter web supabase migration new <descriptive_name>
# write SQL into apps/web/supabase/migrations/<timestamp>_<name>.sql (schema changes only — no seed data)
pnpm --filter web supabase db push
pnpm supabase:web:typegen
```

Enable RLS on every new tenant table; reuse the existing helper functions
(`has_permission`, `has_role_on_account`, `is_account_owner`). See
[Data model §4](./database/01-data-model.md#4-row-level-security-rls).

---

## 6. Quality gates (run before every PR)

```bash
pnpm typecheck
pnpm lint
pnpm format
pnpm test        # unit/integration (see application/03-testing.md)
```

**Nothing in CI runs these.** `workflow.yml`, which used to run typecheck, lint and the secret
scan, is disabled, and the only live pull-request check is an evidence-count script. So a pull
request with no red marks has not been checked; you have to run these yourself.

Two more gates are what a reviewer will actually look for, and they are the ones named in the
definition of done:

```bash
bash domestic/scripts/cleanroom-verify.sh      # must end in CLEAN-ROOM VERDICT: PASS
npx tsc --noEmit                               # clean, or no worse than the base
python3 domestic/scripts/check-slice-pattern.py '<your slice>'   # apps/web slices, ADR-019 s9.2
```

The clean room needs a local Postgres container named `trizel-pg`; see
[`domestic/docs/CLEANROOM.md`](../domestic/docs/CLEANROOM.md). It does not currently reach a clean
PASS on an ordinary developer Mac, for reasons that are nothing to do with your change: this host
has no `pgsodium`, the migration filename ordering reports a shape mismatch, and eight platform
test suites are labelled known red. Record which lines were already red before your change rather
than treating the whole run as your problem.

---

## 7. Ship a change (branch and PR flow)

Base every change on **`domestic/phase-1a`**. It is the only integration branch in this repository.
**`main`, `develop` and `qa` do not exist**, so any older instruction that routes through them
cannot be followed. `branch-guard.yml` only triggers on pull requests into `qa` and `main`, which is
why it has never run once.

```bash
git fetch origin domestic/phase-1a
git checkout -b feat/trz-123-short-slug origin/domestic/phase-1a
# make the change, then run the gates in section 6
git push -u origin feat/trz-123-short-slug
gh pr create --base domestic/phase-1a --title "feat(scope): what changed (TRZ-123)"
```

Branch prefixes in use: `feat/`, `fix/`, `docs/`, `chore/`. Carry the task id in the branch name, in
every commit subject and in the pull request title. The squash subject is permanent, so a wrong id
cannot be corrected after it merges.

**A pull request that finishes only part of a task says so**: `(part of TRZ-123)` in the title and in
each commit subject, not `(TRZ-123)`, and `Refs #<issue>` in the body, never `Closes`. The register
reads recent merged pull request titles and records a bare id as evidence that the whole task is
done, and `Closes` shuts the issue on merge, so one partial merge would close the task. Only the
bracketed form is read as partial, with one id per marker: `(part of TRZ-123) (part of TRZ-124)`,
never `(part of TRZ-123, TRZ-124)`, which records both as done. Prose such as "the last part of
TRZ-123" is not read as partial. The pull request that completes the task carries the plain id and
`Closes #<issue>`, so the issue closes with it.

```bash
gh pr create --base domestic/phase-1a --title "feat(scope): first half of the port (part of TRZ-123)"
```

**Nothing is enforced by a machine.** The organisation is on the GitHub Free plan, so branch
protection and rulesets are refused and no check can be made required. Any of the five people with
write access can push straight to `domestic/phase-1a`. Open a pull request and get a human to read
it anyway, because that review is the only gate there is.

Include a docs update in the same PR if you changed a workflow, permission, table, cron, or
integration (see the PR template's checklist). Full deploy and environment detail:
[Infra / DevOps](./infra/01-devops.md).

---

**Next:** [Documentation index](./README.md) · [Architecture](./application/01-architecture.md) ·
[Troubleshooting](./reference/troubleshooting.md)
