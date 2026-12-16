/**
 * AT-PLT-006 · the tenant context, against the real schema and the real policies.
 *
 * WHY INTEGRATION AND NOT UNIT. Every answer this utility gives is produced by a SECURITY DEFINER
 * function reading `auth.uid()` (`trz_session_authority`, 062; `portal_customer_relationships`,
 * 033). Mocked, the suite would assert that the TypeScript branches on what the mock returned,
 * which is a fact about the mock. The interesting claims - that a customer principal holds `owner`
 * on their own account, that a self-referential relationship is inert, that `trz_has_any` says yes
 * to a customer on a cost gate - are all claims about the DATABASE, and only a database can refute
 * them.
 *
 * FIXTURES ARE THIS FILE'S OWN (nerv/SESSIONS.md rule 11). It creates three accounts, six users and
 * two customer relationships inside one transaction and rolls the whole thing back, so it depends
 * on no seed, mutates nothing another suite owns, and gives the same result in any run order. It
 * can therefore run at clean-room step 7, before scripts/seed-demo.sql exists.
 *
 * ── RULE 12 · WHAT WAS MADE TO GO RED ON PURPOSE, AND WHAT HAPPENED ─────────────────────────────
 *
 * (1) THE WRONG ASSERTION, WRITTEN DELIBERATELY. TC-07 was rewritten as the assertion a role-only
 *     implementation satisfies - `expect((await staffContext(customer, ownAccount)).role)
 *     .toBe('owner')` - and run against a draft with the customer check deleted. It PASSED. That
 *     is the whole finding in one line: a customer principal really is handed a staff context
 *     stamped `owner`, and a test written to describe what the code does rather than what the
 *     requirement says would have shipped it. Three OTHER tests (TC-09, TC-10, TC-12) went red on
 *     that same draft, which is why the suite as a whole was not fooled - but TC-07 alone was.
 *     TC-06 now pins the trap itself, so the finding cannot quietly stop being true.
 *
 * (2) A MUTATION SWEEP over every guard. Each was broken alone; the test that is meant to catch it
 *     did, and the control run stayed 19/19:
 *
 *       mutant                                                    went red
 *       no-session check removed                                  TC-01, TC-01b
 *       accountId defaults to the session's own account           TC-02
 *       assertSessionMatches removed                              TC-14, TC-15
 *       reads customer_relationships directly (drops ADR-013 §2.1) TC-11 + 12 others
 *       customer check moved AFTER the role check                 TC-07, TC-09, TC-10, TC-12
 *       carrier clause moved BEFORE the role check                TC-12
 *
 * (3) THE FIXTURE'S OWN BUG, found by an assertion doing its job. A first draft created all three
 *     team accounts with the same creator; `create_team_account` grants its creator `owner`, so the
 *     carrier's operations manager silently held a seat on the OTHER carrier and TC-05 went red.
 *     The fixture now names a creator per account and asserts its own membership shape before any
 *     test reads it.
 *
 * Requires TRIZEL_TEST_DB. Skips loudly otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import {
  resolvePrincipal, staffContext, customerContext,
  NoSessionError, AccountNotNamedError, NotAMemberError,
  CustomerPrincipalError, StaffPrincipalError, TenantContextError,
  statusForContextError,
  type Rows, type StaffContext, type CustomerContext,
} from '../src/tenantContext.js';
import { PermissionDeniedError } from '../src/authz.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
const uid: Record<string, string> = {};
const acct: Record<string, string> = {};

/**
 * A `Rows` bound to one user, exactly as the demo API's asUser and apps/web's route handler will
 * bind it. Savepoint per statement so an expected database error stays observable without poisoning
 * the outer transaction (the spendAuthService suite's pattern).
 */
function queryAs(userId: string | null): Rows {
  return async (sql: string, params?: unknown[]) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`,
      [userId ? JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' }) : JSON.stringify({})]);
    await client.query(`set role authenticated`);
    await client.query(`savepoint stmt`);
    try {
      const r = await client.query(sql, (params ?? []) as any[]);
      await client.query(`release savepoint stmt`);
      return r;
    } catch (e) {
      await client.query(`rollback to savepoint stmt`);
      throw e;
    } finally {
      await client.query(`reset role`);
    }
  };
}

/** The three ports, filled in for one caller and one named tenant. */
const ports = (userId: string | null, accountId: string | null) => ({
  query: queryAs(userId),
  session: () => (userId ? { userId } : null),
  account: () => accountId,
});

d('AT-PLT-006 · the server-side tenant context', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');

    for (const u of ['tc_ops', 'tc_cust', 'tc_stranger', 'tc_dual', 'tc_other_ops']) {
      const r = await client.query(`select tests.create_supabase_user($1, $1 || '@test.com') as id`, [u]);
      uid[u] = r.rows[0].id;
    }

    await client.query(`set local role postgres`);
    // TEAM accounts on both sides. ADR-013 §2.2: the platform's customer_relationships policy
    // resolves through has_role_on_account(), which is FALSE for a personal account, so a customer
    // onboarded as a personal account cannot read the row that says it is a customer.
    //
    // EACH ACCOUNT IS CREATED BY THE USER WHO SHOULD BELONG TO IT, and that is not cosmetic.
    // `create_team_account` gives its creator an `owner` membership. A first draft created all
    // three with tc_ops, which silently made the carrier's operations manager an owner of the OTHER
    // carrier - and TC-05 ("a staff caller of one carrier is refused the other carrier's tenant")
    // went red, correctly, because the fixture had made the claim false. It is recorded here
    // because a suite whose fixture accidentally grants cross-tenant access is the failure mode
    // this whole task exists to prevent, and it turned up in the task's own test file.
    for (const [name, key, creator] of [
      ['TcLsp', 'lsp', 'tc_ops'], ['TcCust', 'cust', 'tc_cust'], ['TcOther', 'other', 'tc_other_ops'],
    ] as const) {
      await client.query(`select public.create_team_account($1::text, $2::uuid)`, [name, uid[creator]!]);
      const a = await client.query(`select makerkit.get_account_id_by_slug($1) as id`, [name.toLowerCase()]);
      acct[key] = a.rows[0].id;
    }

    // The creator-membership trigger keys on auth.uid(), which is null in a postgres-role fixture
    // session, so every membership is stated explicitly and with the role this suite means.
    await client.query(
      `insert into public.accounts_memberships (user_id, account_id, account_role) values
         ($1,$4,'lsp_operations_manager'),
         ($2,$5,'owner'),
         ($3,$4,'lsp_accounts'), ($3,$5,'member'),
         ($6,$7,'lsp_operations_manager')
       on conflict (user_id, account_id) do update set account_role = excluded.account_role
         -- kit.prevent_memberships_update() RAISES when an UPDATE leaves account_role unchanged,
         -- so a no-op upsert is an error rather than a no-op. Skip those explicitly.
         where public.accounts_memberships.account_role is distinct from excluded.account_role`,
      [uid.tc_ops, uid.tc_cust, uid.tc_dual, acct.lsp, acct.cust, uid.tc_other_ops, acct.other]);

    // The fixture asserts its OWN shape before any test reads it, because the bug above was
    // invisible until an assertion happened to depend on it. Exactly five memberships exist.
    const shape = await client.query(
      `select u.email, a.name as account, m.account_role
         from public.accounts_memberships m
         join auth.users u on u.id = m.user_id
         join public.accounts a on a.id = m.account_id
        where a.id = any($1::uuid[]) order by u.email, a.name`,
      [[acct.lsp, acct.cust, acct.other]]);
    expect(shape.rows.map((r: any) => `${r.email}@${r.account}=${r.account_role}`)).toEqual([
      'tc_cust@test.com@TcCust=owner',
      'tc_dual@test.com@TcCust=member',
      'tc_dual@test.com@TcLsp=lsp_accounts',
      'tc_ops@test.com@TcLsp=lsp_operations_manager',
      'tc_other_ops@test.com@TcOther=lsp_operations_manager',
    ]);

    await client.query(
      `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values
         ($1,$2,'Tc Cust','TC-C1'),
         -- ADR-013 §2.1 · the self-referential shape the demo seed carries as DEMO-C1. It must be
         -- inert: without 033's third clause every operator would hold a customer session over
         -- their own tenant, and TC-07 would go red.
         ($1,$1,'Tc Self','TC-SELF')`,
      [acct.lsp, acct.cust]);

    await client.query(
      `insert into public.tenant_config (account_id, key, value) values
         ($1,'invoice.format_label','"TCLSP_FORMAT"'::jsonb),
         ($2,'invoice.format_label','"TCOTHER_FORMAT"'::jsonb)
       on conflict (account_id, key) do update set value = excluded.value`,
      [acct.lsp, acct.other]);

    await client.query(`reset role`);
  }, 60_000);

  afterAll(async () => { await client.query('rollback'); await client.end(); });

  /* ── failure mode 1 · no session ─────────────────────────────────────────── */

  it('TC-01 · refuses when there is no signed-in session, before touching the database', async () => {
    // account() would answer, and query() would work. The refusal is about the SESSION and must
    // not depend on either, so a route cannot accidentally make an unauthenticated request work by
    // naming a valid account.
    let touched = 0;
    const err = await staffContext({
      query: async (...a) => { touched++; return queryAs(uid.tc_ops!)(...a); },
      session: () => null,
      account: () => acct.lsp!,
    }).catch((e) => e);

    expect(err).toBeInstanceOf(NoSessionError);
    expect((err as TenantContextError).code).toBe('no_session');
    expect(statusForContextError(err)).toBe(401);
    expect(touched, 'no query is issued for an unauthenticated request').toBe(0);
  });

  it('TC-01b · an empty user id is no session, not a user called ""', async () => {
    const err = await staffContext(ports('', acct.lsp!)).catch((e) => e);
    expect(err).toBeInstanceOf(NoSessionError);
  });

  /* ── failure mode 2 · the request names no tenant ────────────────────────── */

  it('TC-02 · refuses 400 when the request does not name a tenant, and never defaults to the caller\'s own account', async () => {
    const err = await staffContext(ports(uid.tc_ops!, null)).catch((e) => e);
    expect(err).toBeInstanceOf(AccountNotNamedError);
    expect((err as TenantContextError).code).toBe('account_not_named');
    // 400 and not 403: this is a defect in the calling route, not a decision about the caller.
    expect(statusForContextError(err)).toBe(400);
  });

  /* ── the happy path ──────────────────────────────────────────────────────── */

  it('TC-03 · a staff caller gets role, persona and permissions from the PLATFORM', async () => {
    const ctx = await staffContext(ports(uid.tc_ops!, acct.lsp!));
    expect(ctx.principal).toBe('staff');
    expect(ctx.accountId).toBe(acct.lsp);
    expect(ctx.userId).toBe(uid.tc_ops);
    expect(ctx.role).toBe('lsp_operations_manager');
    expect(ctx.persona).toBe('operations');
    expect(ctx.acceptedPersonas).toContain('operations');

    // The permission list is computed INDEPENDENTLY here - straight out of role_permissions - and
    // compared, rather than by calling the same function the utility called.
    const expected = await client.query(
      `select array_agg(permission::text order by permission::text) as p
         from public.role_permissions where role = 'lsp_operations_manager'`);
    expect([...ctx.permissions].sort()).toEqual([...(expected.rows[0].p as string[])].sort());
    expect(ctx.permissions.length).toBeGreaterThan(0);
  });

  it('TC-03b · has / hasAny / require answer from that list and nothing else', async () => {
    const ctx = await staffContext(ports(uid.tc_ops!, acct.lsp!));
    expect(ctx.has('shipments.view')).toBe(true);
    expect(ctx.has('a.permission.that.does.not.exist')).toBe(false);
    expect(ctx.hasAny(['nope.nope', 'shipments.view'])).toBe(true);
    expect(ctx.hasAny(['nope.nope'])).toBe(false);
    expect(() => ctx.require(['shipments.view'], 'see shipments')).not.toThrow();
    expect(() => ctx.require(['billing.manage'], 'change the subscription'))
      .toThrow(PermissionDeniedError);
    expect(statusForContextError(new PermissionDeniedError(['x'], 'y'))).toBe(403);
  });

  it('TC-04 · the tenant configuration comes with the context, and is that tenant\'s', async () => {
    const lsp = await staffContext(ports(uid.tc_ops!, acct.lsp!));
    expect(await lsp.config.get<string>('invoice.format_label')).toBe('TCLSP_FORMAT');

    const other = await staffContext(ports(uid.tc_other_ops!, acct.other!));
    expect(await other.config.get<string>('invoice.format_label')).toBe('TCOTHER_FORMAT');

    // A key with no stored row falls back to the registry default through get()...
    expect(await lsp.config.get<number>('volumetric_divisor.AIR_A2A')).toBe(6000);
    // ...and getRequired refuses it, which is the contract a billed number needs.
    await expect(lsp.config.getRequired<number>('volumetric_divisor.AIR_A2A')).rejects.toThrow(/No stored value/);
  });

  /* ── failure mode 3 · not a member ───────────────────────────────────────── */

  it('TC-05 · a staff caller of one carrier is refused the other carrier\'s tenant', async () => {
    const err = await staffContext(ports(uid.tc_ops!, acct.other!)).catch((e) => e);
    expect(err).toBeInstanceOf(NotAMemberError);
    expect((err as TenantContextError).code).toBe('not_a_member');
    expect(statusForContextError(err)).toBe(403);
  });

  it('TC-05b · a signed-in stranger is refused, and a non-existent account is refused the same way', async () => {
    const stranger = await staffContext(ports(uid.tc_stranger!, acct.lsp!)).catch((e) => e);
    expect(stranger).toBeInstanceOf(NotAMemberError);

    const nowhere = await staffContext(ports(uid.tc_ops!, '00000000-0000-0000-0000-0000000000ff')).catch((e) => e);
    expect(nowhere).toBeInstanceOf(NotAMemberError);
    // Deliberately the same code: distinguishing them would answer "does this account exist" for
    // anybody who can guess a uuid.
    expect((nowhere as TenantContextError).code).toBe((stranger as TenantContextError).code);
  });

  /* ── failure mode 4 · a customer principal, which is the one that matters ── */

  it('TC-06 · THE TRAP · a customer principal really does resolve to owner with a large permission set', async () => {
    // This is not a test of the utility. It is a test of the CLAIM the utility exists to answer,
    // pinned here so the finding cannot quietly stop being true. If this ever goes red because the
    // customer no longer resolves to a role, the customer check has become cheap rather than
    // unnecessary - and TC-07/TC-08 are still the assertions that matter.
    const q = queryAs(uid.tc_cust!);
    const authority = await q(
      `select account_role, cardinality(permissions) as n from public.trz_session_authority($1::uuid)`, [acct.cust!]);
    expect(authority.rows[0]?.account_role, 'the customer owns their own team account').toBe('owner');
    expect(Number(authority.rows[0]?.n)).toBeGreaterThan(20);

    // ...and that role passes migration 064's cost-visibility gate on their own account_id.
    const gate = await q(`select public.trz_has_any($1::uuid, array['costs.view','vendors.view','vendors.manage','partners.manage']) as ok`, [acct.cust!]);
    expect(gate.rows[0].ok, 'the customer passes the cost gate on their own account today').toBe(true);
  });

  it('TC-07 · a customer principal is refused a STAFF context over their own account', async () => {
    const err = await staffContext(ports(uid.tc_cust!, acct.cust!)).catch((e) => e);
    expect(err).toBeInstanceOf(CustomerPrincipalError);
    expect((err as TenantContextError).code).toBe('customer_principal');
    expect((err as CustomerPrincipalError).reason).toBe('account_is_a_customer_account');
    expect(statusForContextError(err)).toBe(403);
    // The refusal names the relationship, so an operator reading the log can act on it.
    expect((err as CustomerPrincipalError).relationships.map((r) => r.customerCode)).toEqual(['TC-C1']);
  });

  it('TC-08 · a customer principal is refused a staff context over the CARRIER\'s tenant, with a different reason', async () => {
    const err = await staffContext(ports(uid.tc_cust!, acct.lsp!)).catch((e) => e);
    expect(err).toBeInstanceOf(CustomerPrincipalError);
    expect((err as CustomerPrincipalError).reason).toBe('caller_is_a_customer_of_this_carrier');
    // Not `not_a_member`: the remedy is "use the portal", not "ask someone for access".
    expect((err as TenantContextError).code).toBe('customer_principal');
  });

  it('TC-09 · resolvePrincipal classifies rather than refuses, and a customer context carries no permissions', async () => {
    const ctx = await resolvePrincipal(ports(uid.tc_cust!, acct.cust!)) as CustomerContext;
    expect(ctx.principal).toBe('customer');
    expect(ctx.relationships).toHaveLength(1);
    expect(ctx.relationships[0]!.lspAccountId).toBe(acct.lsp);
    expect(ctx.relationships[0]!.customerAccountId).toBe(acct.cust);
    // There is deliberately no role and no permission list on a customer context.
    expect((ctx as any).permissions).toBeUndefined();
    expect((ctx as any).role).toBeUndefined();
    expect((ctx as any).config).toBeUndefined();
  });

  it('TC-10 · customerContext refuses a staff principal, the mirror image', async () => {
    const err = await customerContext(ports(uid.tc_ops!, acct.lsp!)).catch((e) => e);
    expect(err).toBeInstanceOf(StaffPrincipalError);
    expect((err as TenantContextError).code).toBe('staff_principal');

    const ok = await customerContext(ports(uid.tc_cust!, acct.cust!));
    expect(ok.principal).toBe('customer');
  });

  /* ── the regression the customer check could introduce ───────────────────── */

  it('TC-11 · ADR-013 §2.1 · a self-referential relationship does NOT turn the carrier\'s own staff into customers', async () => {
    // The fixture carries TC-SELF: lsp_account_id = customer_account_id = the carrier. Every member
    // of the carrier's team satisfies "holds the customer account" for that row. 033 excludes it,
    // and this is the assertion that the exclusion is load-bearing rather than decorative.
    const seen = await queryAs(uid.tc_ops!)(`select customer_code from public.portal_customer_relationships()`);
    expect(seen.rows.map((r: any) => r.customer_code)).not.toContain('TC-SELF');

    const ctx = await staffContext(ports(uid.tc_ops!, acct.lsp!));
    expect(ctx.principal).toBe('staff');
    expect(ctx.role).toBe('lsp_operations_manager');
  });

  it('TC-12 · a caller who is BOTH the carrier\'s staff and a contact at its customer keeps the staff context', async () => {
    // tc_dual holds lsp_accounts on the carrier AND a membership on the customer account, so
    // portal_customer_relationships() returns the TC-C1 row for them. Asking about the CARRIER,
    // the seat settles it: refusing here would be a false negative indistinguishable from a
    // permissions bug.
    const rels = await queryAs(uid.tc_dual!)(`select customer_code from public.portal_customer_relationships()`);
    expect(rels.rows.map((r: any) => r.customer_code), 'the fixture really does make tc_dual a customer principal').toContain('TC-C1');

    const carrier = await staffContext(ports(uid.tc_dual!, acct.lsp!));
    expect(carrier.principal).toBe('staff');
    expect(carrier.role).toBe('lsp_accounts');

    // ...and asking about the CUSTOMER's account, the same caller is a customer. One session, two
    // accounts, two principals - which is the whole reason the context is derived per request and
    // not per sign-in.
    const asCustomer = await resolvePrincipal(ports(uid.tc_dual!, acct.cust!));
    expect(asCustomer.principal).toBe('customer');
  });

  /* ── the client asserts nothing ──────────────────────────────────────────── */

  it('TC-13 · nothing in the context comes from the caller: naming another account changes only the refusal', async () => {
    // The only client-supplied input is the account id. It can never ADD authority: every field on
    // the context is read back from the platform for THAT account.
    const own = await staffContext(ports(uid.tc_ops!, acct.lsp!));
    const err = await staffContext(ports(uid.tc_ops!, acct.other!)).catch((e) => e);
    expect(own.role).toBe('lsp_operations_manager');
    expect(err).toBeInstanceOf(NotAMemberError);

    // And the same user id with a DIFFERENT session claim on the connection is caught, rather than
    // being trusted - see TC-14.
  });

  it('TC-14 · a connection that is not acting as the caller fails loudly, not as not_a_member', async () => {
    // The confusing shape this prevents: hand the utility a service-role or superuser connection
    // and auth.uid() is null, so every SECURITY DEFINER answer is empty and a legitimate operator
    // is reported as `not_a_member`. That reads as a permissions bug and would be debugged as one.
    const wrongUser: Rows = queryAs(uid.tc_cust!);
    const err = await staffContext({
      query: wrongUser,
      session: () => ({ userId: uid.tc_ops! }),
      account: () => acct.lsp!,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(TenantContextError);
    expect((err as Error).message).toMatch(/must already be running as the caller's authenticated session/);
    expect(statusForContextError(err), 'a wiring defect is not an HTTP answer').toBeNull();
  });

  it('TC-15 · a connection acting as nobody is the same wiring defect, named', async () => {
    const err = await staffContext({
      query: queryAs(null),
      session: () => ({ userId: uid.tc_ops! }),
      account: () => acct.lsp!,
    }).catch((e) => e);
    expect((err as Error).message).toMatch(/nobody \(auth\.uid\(\) is null\)/);
  });

  /* ── the ports really are async-shaped ───────────────────────────────────── */

  it('TC-16 · session and account may be async, which is what a real route handler needs', async () => {
    const ctx = await staffContext({
      query: queryAs(uid.tc_ops!),
      session: async () => ({ userId: uid.tc_ops! }),
      account: async () => acct.lsp!,
    }) as StaffContext;
    expect(ctx.role).toBe('lsp_operations_manager');
  });
});
