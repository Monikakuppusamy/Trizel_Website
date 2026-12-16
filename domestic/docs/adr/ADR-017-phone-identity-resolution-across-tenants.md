# ADR-017 · Phone identity resolution across tenants

**Status** Accepted · implemented in this change (extends `DEC-19`)
**Date** 9 October 2026

## Context

Under `DEC-19` the Trizel Field app signs a field user in with a mobile number and a one-time code,
and since the handset lost its username/password screen that pair is the **only** credential on the
sole identity path every field user takes.

A phone number is **unique per tenant, not globally**. Migration 051 creates
`field_personas_account_phone_uq` as `UNIQUE (account_id, phone) WHERE phone IS NOT NULL`, so two
accounts may each register the same number, and that is a legitimate state rather than a corrupt
one: an owner-driver who carries work for two LSPs is an ordinary thing in Indian road feeder
service, and the same handset also recurs when a driver moves between operators without the old
seat being deactivated.

`POST /auth/otp/request` resolved the number with no `account_id` filter, no `ORDER BY`, and took
`rows[0]`:

```sql
select demo_username from public.field_personas where phone=$1 and is_active
```

With two matching rows, `rows[0]` is arbitrary heap order. The code was then issued against that
one row, `issue()` put its `account_id` on the session, and **RLS scoped every read and write
downstream correctly to the wrong company.** That is the worst available shape for the defect: no
policy is violated, no error is raised, and nothing looks broken. Today only five tenants hold
`field_personas` rows and no number is shared, so it is unreachable; it becomes reachable the day
Broekman is onboarded as the second tenant beside Lovisa.

Three ways to resolve it:

1. **Tie-break rule** · keep one row but order it deterministically (newest seat, lowest
   `account_id`, most recently active).
2. **Fail closed** · refuse an ambiguous number outright and make it an operations problem.
3. **Ask the driver** · disambiguate by asking which company they are signing in for.

## Decision

**Ask the driver, and ask only after the one-time code has been accepted. Never guess.**

Concretely:

- `POST /auth/otp/request` resolves **every** candidate seat for the number, ordered by company
  name, and records the whole list against the phone. Its response is **unchanged**, and must stay
  unchanged, including the number of tenants that matched.
- `POST /auth/otp/verify` validates the code and consumes it. One candidate issues a session exactly
  as before. More than one returns `409 account_selection_required` with the candidate companies and
  a single-use, two-minute `selection_token`, and **issues no session**.
- `POST /auth/otp/select` takes that ticket plus the chosen `account_id`, which must be one of the
  recorded candidates, and issues the session on that tenant.

## Rationale

- **A tie-break is a guess with better manners.** Any rule picks a tenant the driver did not name,
  and every candidate rule is wrong in a plausible case: the newest seat is wrong for a driver whose
  main employer enrolled them first, and `account_id` order is arbitrary with a straight face. The
  input genuinely does not identify one account, and no ordering adds the missing bit.
- **Asking after the code, not before, is what keeps anti-enumeration intact.** The endpoint's
  existing property is that a phone number cannot be probed for registration, and the count of
  matching tenants is part of what must not leak: a request that answered differently for two
  tenants than for one would tell a prober which numbers are shared. By the time the 409 is
  returned the caller has presented a correct code, so they hold the handset, and naming the
  companies is disclosure to the person who owns those registrations.
- **It fails closed on an un-updated client.** The handset app ships from its own repository, so the
  picker lands after the server. Until it does, an ambiguous number gets a 409 carrying a readable
  `message` and no token. That is option 2 above, reached automatically and without a second code
  path: the fallback is the same mechanism as the fix, not a separate branch that can rot.
- **The pre-authentication query stays on the owner pool.** No session exists yet, so there is no
  tenant to scope to and nothing for RLS to act on. That part was never the defect and is unchanged.
- **The ambiguity is usually worth repairing, not just handling.** A number claimed by two tenants is
  more often a stale seat than a genuine dual engagement, so the server logs the case with both
  company names at `OTP-REQ` time, where operations can see it and correct the data.

## Consequences

**Accepted:** one new public endpoint, one new short-lived credential type (the selection ticket),
and a sign-in that is two round trips instead of one for the ambiguous case. The handset app must
draw a company picker on `409 account_selection_required`; until it does, drivers whose number is
registered twice cannot sign in at all.

**Mitigation:** the picker is the only client work, the 409 carries everything it needs to draw it,
and the ticket is validated against the candidate list recorded at verify time, so it cannot be
pointed at a tenant the number is not registered with.

**Not changed:** `/auth/otp/verify`'s own persona lookup keys on `demo_username`, which carries a
**global** unique (`field_personas_demo_username_key`), so it was never ambiguous and was left
alone. The in-memory `otpRequests` map stays keyed by phone, which is right because one handset
takes one code, but its value now holds the full candidate list: keyed by phone with a single
persona in the value, it was a second place the same ambiguity collapsed.

**Contract version:** unchanged at 2. These three endpoints sit ahead of the
`x-contract-version` gate, the `/auth/otp/request` response is untouched, and the 409 is additive, so
no client is invalidated by the server shipping first.

**Required tests (CI-blocking):** seed one number into two tenants and assert that (a) the request
response is byte-identical to a single-tenant number's, (b) a correct code yields no session and
names both companies, (c) each selection lands in **that** tenant and its `/changes` pull is scoped
to it, and (d) the ticket is single use and refuses an account that was not offered. Lives in
`domestic/packages/demo-api/demoApi.integration.test.ts` beside the rest of the `DEC-19` path.
