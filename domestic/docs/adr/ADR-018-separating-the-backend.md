# ADR-018 · SEPARATING THE BACKEND

> **Note, 19 Nov 2026:** for the Trizel Core only, ADR-020 (`ADR-020-the-trizel-core-is-candidate-a.md`) replaces D3 and D4 and narrows D2. Everything here still governs the current platform.

> **Numbered 018, not 001.** Three ADR series already share one numbering space: the
> Solution Architecture v0.3 defines ADR-001 to ADR-009, and the codebase carries its own
> ADR-003 to ADR-017 in `domestic/docs/adr/`. Those two collide at 003, 007 and 008 and did
> so before this document. This one takes the next free number in the codebase series,
> which is the series the team actually works from.

**Status:** ACCEPTED · **Date:** 12 October 2026 · **Decided by:** Sai Ramamurthy
**Classification: TEAM-SAFE.** This is the architecture the team builds to.
**Triggered by:** Vishnu Kumar S, "Proposal: Separate Backend, Web and Mobile Applications", 12 October 2026.
**Evidence base:** that proposal, plus the architecture gap analysis of 9 October pinned to commit `3c60531`, plus direct measurement on 12 October.

---

> **Amended by Amendment 1 (TRZ-306, below).** The amendment brings this ADR into the repository, restates what stands, records what changed since 12 October and records the answer to the 2 November backend proposal.

---

## AMENDMENT 1 · One platform, and how a framework question gets back in

**Status:** PROPOSED (draft pull request) · **Date:** 9 Nov 2026 · **Decided by:** Sai Ramamurthy, on merge · **Register row:** TRZ-306
**Classification: TEAM-SAFE.**
**Amends:** ADR-018 (12 October 2026). **Partly supersedes:** ADR-019 where the two conflict, which is the port-into-apps/web pattern (see section 6).

### Amendment 1 · 1. Why this amendment

ADR-018 has lived outside the repository, in the project folder, while ADR-019 and the other ADRs live in `domestic/docs/adr/`. That split is itself a defect (ADR-019 section 0 says so). This amendment brings ADR-018 into the repository, restates what still stands, records what changed since 12 October, and records the answer to the 2 November 2026 backend proposal. Two sentences in section 5 of ADR-018 were reworded for the repository copy (one about who had costed the change, one about the client's flexibility on the date); the 12 October original stays in the project folder.

### Amendment 1 · 2. Decisions that stand

| ADR-018 | Decision | State |
|---|---|---|
| D1 | A dedicated backend API | Stands |
| D2 | One repository for the web and backend, not three | Stands for web and backend. Changed on 28 October: the mobile app stays its own repository |
| D3 | The backend is the existing domain package promoted, not rewritten | Stands |
| D4 | No NestJS: a thin HTTP service over the domain package | Stands (see section 4) |
| D5 | Row-level security live on every request | Stands, NON-NEGOTIABLE (see section 5) |
| D6 | Module and subscription gating in the database | Stands |
| D6b | Response envelope and request identifier from the first endpoint | Stands |
| D7 | Mobile is the first client onto the new API | Stands |

### Amendment 1 · 3. What changed since 12 October

D8 ("nothing ships before one environment exists") is superseded by the environment decision of 28 October: **three Svaan-owned projects, one per environment (dev, staging, prod), created in Mumbai for the India platform.** A second regional deployment outside Mumbai is a separate row (TRZ-333) and follows section 7. Where each customer's data lives is a separate decision (TRZ-337 records it for the first customer; it is a register row, not a GitHub issue) and is not made here. The environment rows are TRZ-081, TRZ-084 and TRZ-085.

### Amendment 1 · 4. The answer to the 2 November proposal, and the way back in

The 2 November proposal (NestJS or Java Spring Boot) is **not adopted**. The reasons in ADR-018 D4 still hold: the domain package already has a port seam and knows no HTTP type, so a framework adds structure the codebase already has.

A framework question can be reopened only by **a written, time-boxed pilot on one module, approved by Sai**, judged on three measures and no others:

1. the number of lines needed to enforce a gate on a route;
2. whether a route can be written without its gate and still pass the build;
3. the time to a deployed answer.

The pilot's plan is written and approved before it starts.

**First evidence.** A pilot judged on these three measures was run on 4 November on two modules (rate cards and the user module), in a new NestJS service with its own database design. Its results meet the first measure and, for a route with no gate at all, the second. The third cannot be judged yet, because no host exists. The framework question is therefore looked at again after the Lovisa demo on 4 December, once the dev environment (TRZ-081) gives a place to deploy, with those results as the starting evidence. This amendment adopts patterns from that work (one declared access rule per route with a census, a per-request restricted database role, business rules free of the framework), not its code and not a framework switch.

### Amendment 1 · 5. Row-level security on the service path

D5 stands. On the service path it means:

* the caller's identity comes from the token, and every request sets it before any query (`set_config('request.jwt.claims', ...)`) and drops to the `authenticated` role (`set local role authenticated`);
* a service-role path needs a written exception that names the route and the reason, approved before the route is written;
* what stops a route from skipping this: (a) a census test over routes and actions, so that a route without a declared access rule fails the build (register row TRZ-357); (b) a build check that fails on any use of the service-role client outside the exception list, which this amendment requires and which is added as new work if it does not exist today; (c) the cross-tenant probe in the deployed environment, which is what "stage 1 done" means in ADR-018 section 3.

TRZ-357 covers (a). Check (b) is to be built; nothing here claims it exists.

### Amendment 1 · 6. Moving the web routes onto the service

The order is the register's, and this ADR does not re-order it. The first deployed operation is the reference slice, the customer master end to end through the backend API (TRZ-031; the exact operation is confirmed in review of this amendment). After it, the routes move module by module as the register's Stage 6 rows say: operations (TRZ-033), finance (TRZ-036), admin (TRZ-035), documents (TRZ-040), notifications, outbox and reporting (TRZ-041), the field app API (TRZ-042). ADR-018 section 3, stage 4, still applies: each module's direct database access is removed as it moves, and the count of service-role files falls with it.

ADR-019's integration pattern in `apps/web` describes what exists today and stays as that description. Where it tells a developer to port a desk surface into `apps/web`, this amendment replaces it: the desks stay their own front end and call the backend API. ADR-019 gets a dated pointer to this amendment.

### Amendment 1 · 7. More than one region

The platform must be deployable in more than one region. Which region holds a given customer's data is decided per customer (TRZ-337 records it for the first customer, a register row) and is outside this ADR.

### Amendment 1 · 8. What this amendment does not decide

* where each customer's data lives (TRZ-337 records that decision for the first customer; it is a register row, not a GitHub issue; later customers are decided one by one);
* the legacy-repository protocol (TRZ-307, a register decision row, not yet decided) and the base line for the open stack (TRZ-308, a register row, decided on 4 November 2026);
* whether the Core, built as its own piece, uses a different framework: the Core spike (TRZ-377) may reopen the framework decision for the Core only. If it does, the Core's own architecture record supersedes decisions D3 and D4 for the Core, and never for the platform in production;
* security findings, which are handled through the private security register and are not part of this ADR.

### Amendment 1 · 9. Measured baseline (from Sai's 2 November review; not re-measured here)

| | 12 Oct | 2 Nov (commit 2e535085) |
|---|---|---|
| `apps/web` files that import the domain package | 0 of 2,197 | 0 of 2,242 |
| Files using the all-access database client | 116 | about 112, roughly one fifth of server data access |
| API route files / handlers; server-action files / actions | | 93 / about 121; 118 / about 372 |
| Pages that query the database themselves | | 49 of 143 |
| Domain package | 34 files, 9,894 lines, 41 test files | 35 files, 10,386 lines, 49 test files, a test that enforces its boundary |
| Database | | 221 tables, 51 views, about 380 functions callable by signed-in users; row-level security on 220 of 221 tables |
| Environments | none | none yet; deploy workflow is dispatch-only; the clean-room gate does not run in hosted CI (two light checks do run on pull requests, since 3 Nov) |

### Amendment 1 · 10. The reference slice, and the template each module copies (TRZ-031)

**Added:** 15 Nov 2026, with TRZ-031. The operation section 6 names is the customer master: create, edit, list and read a customer, through the backend API (`domestic/packages/demo-api/routes/cus.ts`), signed in with a Supabase Auth token, with the screen in the admin desk (`domestic/packages/ui-harness/src/admin/Customers.tsx`).

**The template.** A module moving onto the backend copies these five parts, in this order.

1. **The business rule lives in the database service, not in the route.** The customer master's create, edit, list and read are database functions that run as the caller (`trz_create_customer`, `trz_update_customer`, `trz_customer_directory`, `trz_customer_detail`). Each checks the permission itself, and the table policies apply underneath. A step that cannot run as the caller (creating the counterparty's account) is one small definer function with its search path pinned, that checks the permission first.
2. **The route is a declared row.** Each route is one entry in the module's table (`CUS_ROUTES`): method, the registry path key, the permissions it needs (a required, non-empty list), the sentence its refusal uses, and a handler. The handler is given a query function, the account and the parsed body. It never opens a transaction, never reads the account from the request, and never writes the response.
3. **One runner applies the rule** (`domestic/packages/demo-api/declaredRoutes.ts`, `runDeclared`). Inside the one transaction that `asUser` opens as the caller, before the handler runs, it checks that the transaction is the caller (role `authenticated`, `auth.uid()` the token's user), then asks the declared permission on the account of the verified seat, then runs the handler. Each failure refuses the request before the handler's first query. The account is the seat the token resolved to: `x-account-id` only chooses among the caller's own seats (section 6 of the API reference). The handler's account, path parameters, body and URL are the ones the runner checked: a module's own extra arguments are laid down first, and their type may not use those names.
4. **The registry row and the census.** Each route has its row in `public.trz_write_paths` with the same permissions. Two tests hold the module to it: a census with no database (`cusAccessCensus.test.ts`) drives every row through the real runner and fails if a row has no rule, if the rule is not the first thing asked, if a refusal lets any other query run, or if the account comes from the request. The same file reads the declared-route files' source and fails on the ways in it names: opening a transaction, a pool or a client, or changing the role or the request's claims. That part is lexical: it catches those spellings in those files, not every way a file could reach the database (a statement built at run time, or a helper imported from elsewhere, would pass it). An integration test (`customerMaster.integration.test.ts`) signs in with real Supabase tokens, proves create, edit and list, the permission matrix per platform role, a person with seats at two companies, and that the declared table equals the registry row for row.
5. **The database half and the screen.** The module's pgTAP suite proves the policies and functions refuse what the route refuses (for customers, `migrations/tests/cus_customer_master.test.sql`). The desk screen calls the routes and hides what the caller may not do; hiding a button is a courtesy, and the route still refuses.

**What this measures against section 4.** Lines to enforce a gate on a route: one field in its table entry. Whether a route can be written without its gate and still pass the build: not in a module built this way; the type refuses an empty or missing rule, the runner refuses one anyway, and the module's census fails on the ways in to the database it names in the module's file. The censuses are per module, so each module that moves brings its own; the modules not yet moved keep their inline checks and the path census they have today.

**Not yet part of the template.** The desk shell still signs in with the demo sign-in; moving it to Supabase Auth is its own change. The request identifier is not yet passed to `emit_domain_event` as the correlation id. Check (b) of section 5 (the build check on the service-role client) and the deployed cross-tenant probe (c) are still to be built.

---

## THE ORIGINAL ADR-018, 12 OCTOBER 2026 (text unchanged except two sentences in section 5, see Amendment 1 section 1)
## 1. The problem, agreed

Vishnu's diagnosis is accepted in full. It was reached independently of the 9 October audit and matches it, which is why it is being acted on quickly rather than studied further.

| Finding | Measured |
|---|---|
| No dedicated API layer | 0 of 2,197 `apps/web` files import the domain package |
| The mobile app has no supported way to reach data | The mobile app has no Supabase client. Its only path is a demo API whose own documentation says it "is not a product API and never becomes one" |
| Business logic reaches the database directly from the web app | 116 files use the service-role client, 44 of them API route handlers |
| Subscription and module access are enforced only in the web app | 49 files app-side. In the database, 4 policies mention subscriptions and all four are `read_self` on the billing tables. **There is no database-level module gating at all** |

**Consequence if nothing changes:** every new client, module or partner integration adds another workaround. Vishnu is right that this compounds, and right that fixing it later costs more.

---

## 2. Decisions

### D1 · A dedicated backend API is adopted. ACCEPTED.

Web, mobile and any future partner integration call one API. That API owns business rules, authorisation, subscription and module access, and background work.

### D2 · One repository, three deployables. NOT three repositories.

**Rejected:** three separate repositories, as proposed.

**Reason:** the project today has zero deployed environments, zero secrets, and continuous integration that has never executed a single job. Going from one undeployed application to three triples a problem we have not solved once, and buys three pipelines, three secret stores and three release cycles before we have one.

**This is reversible.** Splitting a repository later is straightforward. Rejoining three is not. Revisit once one deployable is in production and the pipeline is proven.

### D3 · The backend is the existing domain package promoted, not a new build.

```
domestic/packages/domain    34 files   9,894 lines   41 test files
HTTP types inside it:        2 files
route modules already on it: 13
```

It already has the separation the proposal asks for: a port seam that takes three functions and no HTTP type, so the same code runs under any caller. That boundary is **enforced by a test** that fails the build on a forbidden import, even inside a comment.

Starting fresh would discard a tested core, 715 row-level security policies, a transactional outbox and a working boundary. **Promote it. Do not rewrite it.**

### D4 · No NestJS. A thin HTTP service over the domain package.

The target architecture permitted "NestJS or a justified alternative". This is the justification.

The domain package exposes a three-function port and knows no HTTP type, so the framework around it does very little work. NestJS brings a module system and dependency injection that duplicate structure this codebase already has, costs the team learning time it does not have, and adds weeks to a twelve-week window.

**Keep the shape of the existing 13 route modules.** Replace the authentication layer, add deployment, harden. That is the work.

### D5 · Row-level security stays live on every request. NON-NEGOTIABLE.

This is the one constraint that cannot be traded.

```
service_role    bypassrls = true
authenticated   bypassrls = false
```

**A backend holding a service-role connection switches off all 715 policies.** Every isolation guarantee then lives in application code, which is the weakness this change exists to remove, relocated rather than fixed.

Every request must do what the domestic module already does:

```
set_config('request.jwt.claims', <the caller's identity>)
set local role authenticated
```

The connection may be privileged. **The query must not be.** Any service-role path requires a written exception naming the route and the reason, approved before it is written, not reviewed after.

### D6 · Subscription and module gating moves into the database, not only into the backend.

Vishnu proposes the backend becomes the single place these are checked. That is better than today and still not enough: "the backend is the only database client" is a promise that decays the first time something needs a direct connection.

Express module access the way permissions are already expressed, as a database function used by policies. Then a bypass is impossible rather than merely discouraged.

### D6b · The new API honours the v0.3 contract standards from the first endpoint, not afterwards.

Added 12 October after reconciling Solution Architecture v0.3 against the code. These are specified in v0.3 sections 7.2, 7.3 and 17.1 and **are not implemented anywhere today**. Retrofitting them across a finished API is far more expensive than writing them in, so they are binding on the first endpoint.

**Response envelope**, every success:

```
{ "data": { ... }, "meta": { "requestId": "...", "timestamp": "..." } }
```

**Error contract**, every failure:

```
{ "error": { "code": "VALIDATION_ERROR", "message": "...",
             "details": [ { "field": "declared_weight", "code": "REQUIRED" } ] },
  "meta": { "requestId": "..." } }
```

The current demo API returns the bare object with no envelope, and errors as a flat `{error, message}` with no field detail.

**Request identifier, and this is the one with teeth.** v0.3 section 17.1 asks for a correlation identifier linking the user action to the transaction, the event, the background job, the notification and the audit trail. **Half of that chain already exists**: `domain_events` carries `correlation_id` and the outbox processor propagates it. The API end does not generate one, so the chain starts nowhere.

Generate a request identifier at the edge, return it in `meta`, and pass it into `emit_domain_event` as the correlation identifier. That completes a chain that is already three quarters built.

Also binding from v0.3 section 7.1, and already honoured, so do not regress it: pagination on list endpoints, allow-listed filtering and sorting, server-generated identifiers, and never accepting a tenant identifier from the client as the source of authorisation truth.

### D7 · Mobile is the first client onto the new API. ACCEPTED as proposed.

Correct, because it is the only client with no supported path at all today.

### D8 · Nothing ships before one environment exists.

The backend extraction and the first deployed environment proceed together, and **the environment lands first.** A second undeployed application helps no one, and the clean-room gate that already exists is excellent and is run entirely by hand.

---

## 3. Sequence

Each stage ends with something running, not something written.

| # | Stage | Done means |
|---|---|---|
| 0 | **One environment.** A hosted database project, secrets, and CI running the existing clean-room gate | A pull request gets an automated verdict. This has never happened |
| 1 | **Backend core deployed.** The domain package behind a thin HTTP service: real authentication, account access, audit, and the per-request role drop of D5 | The service answers in a deployed environment, and a cross-tenant probe fails as it should |
| 2 | **Shipments module on the backend** | One real operation completes end to end through the API |
| 3 | **Mobile connected to it** | The field app signs in with real authentication and syncs against the deployed backend, not a demo server |
| 4 | **Web moved across, module by module** | Each module's direct database access is removed as it moves. Count it down from 116 files |

Stage 0 is the one that has been owed since August and is blocking everything behind it.

---

## 4. Out of scope, deliberately

| Item | Why |
|---|---|
| Three repositories | D2. Revisit after stage 1 |
| NestJS | D4 |
| Prisma | 715 policies, 284 security-definer functions, 157 triggers and 266 constraints cannot live in a schema file. Type safety is better bought by regenerating the Supabase types, which are already wired and have not been run since August |
| Redis and BullMQ | The outbox writes the event and its queue row in the same transaction as the business change. A separate queue cannot, and buys a dual-write problem instead |
| A public partner API | Real scope, no current demand |

---

## 5. What this costs, and the decision that follows

**The timeline does not currently support this.** Twelve weeks from signing, 2,554 hours of backlog, roughly 1,440 hours of capacity from three developers. That is 56 percent, before this change and before the frontend port identified on 9 October.

Doing this later costs more, as the proposal says. What it costs to do it now has not been worked out yet. **Scope or staffing has to move, and that is a founder decision, not an engineering one.**

Three ways to pay for it, to be decided before stage 1 starts:

| Option | Effect |
|---|---|
| **A. Cut Phase 1A scope** | Name the modules that ship after go-live. Fastest, and the honest one |
| **B. Add a developer** | Changes the arithmetic, costs money, and takes weeks to be useful |
| **C. Move the date** | Cheapest in money, but it needs a conversation with the client first |

**Doing none of the three means the date slips anyway, without anyone having chosen it.**

---

## 6. What Vishnu is asked to produce

Not more analysis. A plan.

1. **A stage-by-stage plan with dates**, against the sequence in section 3, showing what the twelve-week date looks like with this change in it.
2. **The scope that has to come out to pay for it**, named module by module, as his recommendation for the founder to accept or change.
3. **A written note on how D5 is honoured** in the new service: where the identity comes from, where the role drop happens, and what prevents a route from skipping it.
4. **Confirmation of which two codebases he compared**, and whether he has access to the Malvin production repository. Our organisation has no repository named `trizel-ai-svaan`, and the enterprise invitation is still unaccepted on our side.

---

## 7. Record

| | |
|---|---|
| Proposal accepted in principle | Yes, in full on diagnosis |
| Modified on | Repository count (D2), build versus promote (D3), framework (D4) |
| Added as a hard constraint | Per-request row-level security (D5), database-level module gating (D6) |
| Open, and owned by the founder | The scope and schedule decision in section 5 |
