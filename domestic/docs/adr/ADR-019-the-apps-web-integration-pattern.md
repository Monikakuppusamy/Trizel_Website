# ADR-019 · The `apps/web` integration pattern, and the reference slice that sets it

**Status:** ACCEPTED, 14 October 2026
**Supersedes nothing. Completes what TRZ-030 recorded as delivered and did not deliver.**

> **Note, 9 Nov 2026:** ADR-018 Amendment 1 (TRZ-306) replaces the port-into-`apps/web` pattern where
> the two conflict: the desks stay their own front end and call the backend API. This ADR stays as
> the description of what exists today.

## 0 · Why this file exists, which is itself the finding

`TRZ-030` is marked `COMPLETE (verified 12 Oct)`. Its acceptance criteria require an ADR that
"names the reference slice, the folder layout in `apps/web`, the auth and permission pattern
... and how integration tests move; lists what is deliberately not moved."

It was closed with the note *"Superseded by ADR-018, 12 Oct"*. Measured on 14 October against
`04_ARCHITECTURE/TRIZEL_ADR_018_BACKEND_SEPARATION.md`:

| required by TRZ-030 | present in ADR-018 |
|---|---|
| the reference slice | absent |
| the folder layout | absent |
| the auth and permission pattern | absent |
| how integration tests move | absent |
| what is deliberately not moved | absent |

The phrase "reference slice" appears in **no document in this repository**. ADR-018 is a good
decision about a different question: whether the backend is separated, into how many
repositories, over which runtime. It says nothing about how a web route is written.

`TRZ-028`, which eleven tasks and roughly 410 hours of porting copy, depends on `TRZ-030` and
requires "template section added to ADR-017". **The repository's ADR-017 is
`ADR-017-phone-identity-resolution-across-tenants.md`**, an unrelated subject. So the person
starting the task that sets the pattern for the entire product had no pattern to follow and a
pointer to the wrong file.

This ADR writes the pattern down. **It is derived from code that already exists, not
invented**, which is the only reason it can be trusted on the day it is written.

### A note on the number

018 is skipped here on purpose. `ADR-018` exists, but in
`~/Desktop/Malvin SCM/04_ARCHITECTURE/`, outside this repository. No file named `*018*` is in
`domestic/docs/adr/`; a grep for the string finds only this file, quoting it. The ADR series has already
survived one collision (the specification set numbered 001 to 009 against this repository's
003 to 017, resolved by renumbering the specification series to `SA-`). Reusing 018 inside the
repository would create a second one. **The split itself is a defect: ten ADRs live here and
one lives in the project folder. They belong in one sequence, in this repository.**

---

## 1 · Context

`apps/web` is Makerkit. It already contains working, permission-aware, multi-tenant routes,
built before SVaaN took over, and nobody wrote down the conventions they follow. Eleven port
tasks are queued behind a "reference slice" that was never defined, so each port would have
re-decided folder layout, data access, permission checks and test placement.

The question this answers is narrow and practical: **when a developer ports a domestic surface
into `apps/web`, what exactly do they write, and where?**

---

## 2 · Decision · the reference slice is the customer master, and it already exists

The reference slice is `app/home/[account]/customers`. It is named here rather than built
because, measured on 14 October, it is **substantially already implemented**:

```
app/home/[account]/customers/
  page.tsx                                       43 lines, the list route
  [id]/page.tsx                                  the detail route
  [id]/_components/customer-profile-card.tsx
  _components/customers-list-view.tsx            97
  _components/customers-list-client.tsx
  _components/invite-customer-dialog.tsx        232
  _components/received-customer-invitation-card.tsx
  _components/received-customer-invitations-tab.tsx
  _lib/server/customer-actions.ts
  _lib/server/customer-profile-actions.ts
  _lib/server/get-customer-details.ts
  _lib/server/received-customer-invitation-actions.ts

11 of these files import @kit/ui.
```

**Consequence for `TRZ-028`: it is not 16 hours of new screens.** It is verification, the gaps
in section 6, and this template. An estimate built on the belief that the screens do not exist
is wrong in the cheap direction, and the task should be re-estimated rather than quietly
delivered early.

---

## 3 · Decision · the folder layout

One directory per entity under `app/home/[account]/`, and these names, because this is what the
existing routes use:

| path | holds | rule |
|---|---|---|
| `page.tsx` | the list route | server component, thin. Resolves params, renders a header and one view component |
| `[id]/page.tsx` | the detail route | same shape |
| `_components/` | client and view components for the list | `_` prefix keeps it out of the router |
| `[id]/_components/` | components only the detail route uses | do not hoist a detail component to the parent to "share" it until a second caller exists |
| `_lib/server/` | server actions and queries | `'use server'` and `import 'server-only'` at the top of every file |
| `_lib/server/__tests__/` | tests for that route's server logic | precedent: `app/home/[account]/invoices/_lib/server/__tests__/lsp-invoice-access.test.ts` |

A route file does three things and no more: resolve the params, render the page chrome, and
hand an account identifier to one component. `customers/page.tsx` is 43 lines and that is the
ceiling, not the average.

**Internationalisation is not optional.** Every route wraps its default export in `withI18n`
and builds `generateMetadata` from `createI18nServerInstance`, and every user-visible string
goes through `<Trans i18nKey={...} />`. The field app ships Hindi and Tamil; the web surface
is held to the same standard rather than retrofitted.

---

## 4 · Decision · the auth and permission pattern

### What the existing code does

`_lib/server/customer-actions.ts`, which is the pattern of record:

```ts
'use server';
import 'server-only';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';
```

and inside the action, in this order:

1. **The account is resolved from the route's slug, never from the client.** The browser sends
   a slug; the server reads `accounts` and gets the `id`. A client-supplied `account_id` is not
   trusted and is not accepted.
2. **The account type is checked** (`account_type !== 'lsp'` is refused with a sentence, not a
   boolean).
3. **The permission is checked by RPC**:
   `client.rpc('has_permission', { user_id, account_id, permission_name: 'invites.manage' })`.
4. **A refusal returns `{ error: '<sentence a person can act on>' }`**, logged through
   `getLogger` with a context object. It does not throw, and it does not return a bare false.

### The three rules that follow, and the one trap

- **`enhanceAction` with a zod schema, always.** It is where authentication is enforced and the
  input is validated. An action without it is reviewing nothing.
- **`getSupabaseServerClient()` is the default.** It carries the caller's session, so RLS
  applies. `getSupabaseServerAdminClient()` exists and bypasses RLS; a use of it needs a
  comment saying why, and a reviewer should treat it as the most interesting line in the diff.
- **The permission name belongs in one place.** And the reference slice does not do this: measured
  on 14 October, `'invites.manage'` is spelled **four times across two files**
  (`customer-actions.ts` lines 162, 403 and 573, and
  `received-customer-invitation-actions.ts` line 141). The rule stands and the slice currently
  breaks it, which makes it a concrete thing `TRZ-028` can fix rather than a platitude. A reviewer
  who sees a fifth literal should say so.

**The trap, recorded because it will bite:** the web surface checks permissions with the
PLATFORM's `has_permission` RPC. The domestic surface has its own gates (`trz_may_see`,
`trz_has_any`, and the `SECURITY DEFINER` functions the clean room now censuses). **These are
two different authorisation systems over one database.** A ported domestic screen must say
which one it is using and must not assume agreement between them. Where a domestic action is
involved, the domain's own check is authoritative, because that is the one RLS enforces at the
row.

### Schema validation across the seam

Domestic domain code built against `zod/v4` cannot hand a schema to `enhanceAction`, which
takes the classic v3 `ZodType` across 304 call sites. One zod is installed (3.25.76, both
exports). A schema that crosses into `enhanceAction` is written with the classic import. See
`domestic/packages/domain/src/events.ts` for the only file on the v4 export and the comment
that explains why.

---

## 5 · Decision · how integration tests move

They do not move. **The seam moves to them.**

`domestic/packages/domain/src/tenantContext.ts` exports a port, not a framework:

```ts
export type Rows = (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
export type TenantContext = StaffContext | CustomerContext;
export function statusForContextError(e: unknown): number | null;
```

A `Rows` is one function bound to one user. The 22 integration suites in
`domestic/packages/domain/tests/` build theirs by setting `request.jwt.claims` and switching
role; the demo API builds its with `asUser`; `apps/web` builds its from the Supabase server
client. The domain code cannot tell the difference, which is the point, and
`tenantContext.integration.test.ts` says so in its own header: *"exactly as the demo API's
asUser and apps/web's route handler will"*.

So:

- **Domain behaviour is tested where the domain lives**, against a real database, in
  `domestic/packages/domain/tests/`. Those 22 suites do not get copied into `apps/web`.
- **Route behaviour is tested beside the route**, in `_lib/server/__tests__/`. What belongs
  there is what the domain cannot see: did the action resolve the right account from the slug,
  did it refuse the wrong seat, did it map a domain error to the right HTTP status via
  `statusForContextError`.
- **No route handler writes SQL.** It builds a `Rows` and calls the domain.

**Owed, and named here so it is not forgotten: there are ZERO tests under the customers
directory.** A first pass of this claim was wider and wrong, so it is stated exactly: the only
`apps/web` test that mentions customers at all is
`invoices/_lib/server/__tests__/lsp-invoice-access.test.ts`, which tests the invoices route and
happens to name customers in a fixture. The reference slice is the one surface that must have a
test of its own, because that test is the template too.

---

## 6 · What is deliberately not moved

| | Why |
|---|---|
| **The 22 domestic integration suites** | They test the domain against a database. Moving them into the web app would couple domain correctness to Next.js |
| **Any SQL into a route handler** | The port seam exists so that the domain owns its queries. A route that writes SQL has reimplemented the domain badly |
| **The demo API** | It stays as the mobile client's server and as the black-box surface the clean room drives. It is not a staging post for `apps/web` |
| **`service_role` into the request path** | It has `bypassrls = true`. Nothing on a request path uses it |
| **The field app** | Separate repository, separate release path, its own schema at db v8. It consumes the API; it is not ported into the web app |
| **The platform's own screens** | Accounts, memberships, billing, invitations are Makerkit's. We integrate beside them and do not fork them |
| **The declarative schema** | `schema_paths` is empty by decision (TRZ-093). The schema is defined by migrations |

---

## 7 · Consequences

1. **`TRZ-030` must be re-opened or restated.** Its deliverable did not exist when it was
   closed. This ADR is that deliverable; the register should point at this file.
2. **`TRZ-028`'s acceptance must point here**, not at `ADR-017`, and its estimate should be
   revisited now that the screens are known to exist.
3. **A reviewer has something to review against.** Before this file, "does this port follow the
   pattern" had no answer.
4. **The two authorisation systems are now written down.** That is the most likely source of a
   future tenant-isolation defect in a ported screen, and it was previously undocumented.
5. **The ADR split should be closed.** ADR-018 belongs in this directory with the other ten.

## 8 · What is asserted here versus what is verified

**Verified by reading the code on 14 October:** the file layout, the import set, the order of
checks in `customer-actions.ts`, the `has_permission` RPC call and its permission string, the
`__tests__` precedent under `invoices`, the `tenantContext` exports, the suite counts, and the
absence of any `apps/web` test naming the customers route.

**Not verified:** that these screens render correctly in a browser. `apps/web` has no
`node_modules` on the machine this was written on, and the build host named in the project's
own guidance has been offline since 10 October. **`TRZ-028` owes the browser evidence its
acceptance criteria ask for.** This ADR documents the pattern in the source; it does not claim
the screens work.

---

## 9 · The template, with an exit code (TRZ-028, 14 October)

Sections 2 to 6 describe the pattern. This section is what a port actually does, and why the
description alone turned out not to be enough.

### 9.1 · The pattern was already copied once, and the gate did not survive

`app/home/[account]/vendors` is a hand copy of the customers slice, made before this ADR existed.
The file names match, and `received-vendor-invitation-actions.ts:141` sits at the same line as its
customers twin. Measured on 14 October **before** the customers column was repaired by this task,
so the customers figures below are the state the copy was made from, not the state now:

| | customers | vendors |
|---|---|---|
| server files | 4 | 4 |
| actions | 9 | 8 |
| actions calling `has_permission` | 4 | **1** |
| `getSupabaseServerAdminClient()` with no justifying comment | 5 | 4 |
| `'use server'` files missing `import 'server-only'` | 1 | 1 |
| tests | **0** | **0** |

After this task: customers has 1 test, 0 unjustified bypasses, 0 files missing `server-only`, and
every action either calls the gate or names where its gate lives. Vendors is unchanged and still
fails the checker on 14 blocking findings.

`inviteCustomerAction` checks `invites.manage`. `inviteVendorAction`, the same operation on the same
shape of data, checks nothing. The single vendors check is on accepting an invitation, not on
sending one. **Eleven port tasks are queued behind this slice.** A document did
not stop the first copy from dropping the checks, so the rules below are enforced by a script.

### 9.2 · `domestic/scripts/check-slice-pattern.py`

```bash
python3 domestic/scripts/check-slice-pattern.py 'apps/web/app/home/[account]/customers'
python3 domestic/scripts/check-slice-pattern.py --all     # a census, not a gate
```

Exit 0 PASS, 1 FAIL, 2 not a slice, and it ends in one line the way the clean room does. **Run it on
your slice before the pull request.** Blocking rules:

| | |
|---|---|
| **R1** | a `'use server'` file also has `import 'server-only'` |
| **R2** | every `getSupabaseServerAdminClient()` has a comment above it saying why |
| **R3** | every action either calls `has_permission`, or a comment says what gates it instead |
| **R4** | `permission_name` comes from `PERMISSIONS`, never a literal and never a cast |
| **R5** | `_lib/server/__tests__/` holds at least one test |

Advisory: `withI18n`, `generateMetadata`, and a route file over 60 lines.

**It reads source text. A PASS says nothing about whether the database enforces anything**: that is
pgTAP's job. What it catches is the pattern being copied with its gate removed, which is the thing
that actually happened.

### 9.3 · A gate may live in three places, and the code must say which

This is the correction section 4 needed. Demanding `has_permission` in every action was wrong: four
of the nine customers actions do not call it and all four are properly gated elsewhere.

| where the gate lives | example | how to satisfy R3 |
|---|---|---|
| **`has_permission` in the action** | `inviteCustomerAction` | nothing to write, the call is the evidence |
| **Inside a `SECURITY DEFINER` function** | `cancel_customer_invitation` raises unless `has_permission(auth.uid(), v_lsp_account_id, 'invites.manage')`; `get_received_customer_invitations` raises unless `has_role_on_account(p_account_id)` | name the function, the check and the migration that defines it |
| **An explicit membership read** | `updateCustomerProfileAction` reads `accounts_memberships` for `(user.id, data.lspAccountId)` | name the table and the pair it matches on |

**The SQL-side gate is the stronger one**, because it applies to every caller rather than to one
route, so do not duplicate it in TypeScript. **What is never acceptable is an action with no gate in
any of the three places**, and R3 exists because that is indistinguishable from an oversight unless
somebody writes down which one applies.

**One honest exception, flagged rather than hidden.** `getReceivedCustomerInvitationsAction` takes
`accountId` from the caller, which section 4 rule 1 forbids. It is safe because the function
validates it, and the comment at that line says so. **Copy the slug shape or the validated-in-SQL
shape. Never copy an account id straight from the payload into a query.**

**A product question, recorded and not changed:** membership lets any member of an LSP account edit
a customer profile, where invitations need `invites.manage`. Whether that is intended is for the
founder and the technical authority, not for a pattern commit.

### 9.4 · The permission name

`apps/web/lib/permissions.ts`. `PERMISSIONS.invitesManage`, not `'invites.manage'`, because
`satisfies Record<string, AppPermission>` checks every value against the generated database enum, so
a typo becomes a type error instead of a silent refusal. The 44 enum values are not restated there.

Section 4 said this rule was broken by four occurrences across two files. Measured across `apps/web`
it is wider: **60 `permission_name:` call sites, 13 distinct spellings, two cast styles for the same
permission, and one `'invoices.admin' as any`.** Only the reference slice is converted here. The rest
is named debt, not silently expanded into this change.

**A note on R3, because the rule bit its author.** Its first version tested whether the string
`has_permission` appeared in the action. The moment the four exemptions below gained comments
explaining where their gates live, all four passed on the strength of the word appearing in prose.
The rule now strips comments before looking for a call, and rewording an exemption comment so it no
longer declares itself makes the slice FAIL. A gate that can be satisfied by a comment is not a
gate.

### 9.5 · The test, and the thing that makes it worth having

`customers/_lib/server/__tests__/customer-actions-permission-gate.test.ts`. Six tests, 1.4 seconds,
no database. Copy its shape.

It asserts four things a mock cannot fake: the permission is checked against the **slug-resolved**
account id, the permission name is the enum value, a failed check means the **RLS-bypassing admin
client is never reached**, and a non-LSP account is refused before the check.

**Every assertion was ablated.** Removing the `!hasPerm` refusal, using the wrong permission name,
and disabling the account-type gate each fail it. A fourth ablation, reading an injected
`data.account_id`, **passed**, and the reason is recorded in the test: zod strips unknown keys, so
the defence is the schema rather than the body, and breaking it needs `.passthrough()` and a body
read together. **A test nobody has tried to break is not evidence.** The repo's existing suites
mostly assert that a mock returned what the mock was told to return; do not copy that.

### 9.6 · What TRZ-028 did not deliver

- **Browser evidence is still owed.** `pnpm install` succeeds and vitest runs, but no Supabase
  instance or dev server was started, so nothing here claims the screens render.
- **A full `tsc` was not run.** It needs about 12GB and the policy is to build on the Engine. A
  scoped typecheck was deliberately not substituted: filtering `tsc` to changed files discards the
  fan-out that matters.
- **The `apps/web` suite is not green, and was not before this change.** On `domestic/phase-1a` at
  `b832bae`, the customers and invoices subset alone is **9 test files and 15 tests failing**,
  identical with and without this change. TRZ-094 owns establishing that baseline and is still
  `PLANNED ONLY`.
- **The other 14 slices are not converted.** `--all` reports **260 blocking findings**, invoices 84
  and rate-cards 47. Fixing them is not this task.
