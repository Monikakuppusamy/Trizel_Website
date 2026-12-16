/**
 * AT-FIN-003 · INTEGRATION tests against the live baseline clone.
 *
 * Each service call runs inside a transaction that first assumes the
 * authenticated role with real JWT claims — RLS and has_permission run exactly
 * as they will on the platform. Fixtures reuse the SAME helpers the pgTAP
 * suite installed (tests.create_supabase_user, public.create_team_account).
 *
 * Requires TRIZEL_TEST_DB to point at the clone; skips (loudly) otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import {
  createSpendAuthService, DuplicateActivePoError, PermissionDeniedError,
  InvalidTransitionError,
} from '../src/spendAuthService.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string;
let customerId: string;
let ownerUid: string;
let memberUid: string;

/** Run one statement as an authenticated user (claims + role set first). */
function runnerAs(uid: string) {
  return async (sql: string, params: unknown[]) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`,
      // aal matters: restrict_mfa_* RESTRICTIVE policies call is_mfa_compliant(),
      // which reads the aal claim — a JWT without it filters EVERY row.
      [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set role authenticated`);
    // Everything runs inside ONE outer transaction (rolled back at the end), so
    // an EXPECTED database error (23505 duplicate-ACTIVE) would abort it for
    // every later test. Savepoint per statement: rollback to it on error, so
    // the error is observable without poisoning the transaction.
    await client.query(`savepoint stmt`);
    try {
      const r = await client.query(sql, params as any[]);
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

d('AT-FIN-003 · spend authorisation CRUD against the real schema', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');   // everything rolls back afterwards

    const u1 = await client.query(`select tests.create_supabase_user('fin3_owner','fin3_owner@test.com') as id`);
    const u2 = await client.query(`select tests.create_supabase_user('fin3_member','fin3_member@test.com') as id`);
    ownerUid = u1.rows[0].id; memberUid = u2.rows[0].id;

    await client.query(`select public.create_team_account('Fin3Team'::text, $1::uuid)`, [ownerUid]);
    const t = await client.query(`select makerkit.get_account_id_by_slug('fin3team') as id`);
    teamId = t.rows[0].id;

    // The add-creator-membership trigger keys on auth.uid(), which is NULL in a
    // postgres-role fixture session — insert the owner membership explicitly,
    // exactly as the export's own pgTAP files do.
    await client.query(
      `insert into public.accounts_memberships (user_id, account_id, account_role) values ($1,$2,'owner')
       on conflict do nothing`,
      [ownerUid, teamId]);

    // member role holds purchase_orders.view but NOT .manage — the denial fixture
    await client.query(
      `insert into public.accounts_memberships (user_id, account_id, account_role) values ($1,$2,'member')`,
      [memberUid, teamId]);

    const c = await client.query(
      `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
       values ($1, $1, 'Fin3 Customer', 'FIN3-1') returning id`, [teamId]);
    customerId = c.rows[0].id;
  });

  afterAll(async () => { await client.query('rollback'); await client.end(); });

  const base = () => ({
    accountId: teamId, customerId, poNumber: 'PO-FIN3-1', authorisedAmount: 250000,
    effectiveDate: '2026-08-22', expiryDate: '2026-11-30',
  });

  it('creates an ACTIVE authorisation as a user with purchase_orders.manage', async () => {
    const svc = createSpendAuthService(runnerAs(ownerUid));
    const row = await svc.create(base());
    expect(row.status).toBe('active');
    expect(row.po_number).toBe('PO-FIN3-1');
  });

  it('rejects a second ACTIVE for the same customer with the TYPED error, not a 500', async () => {
    const svc = createSpendAuthService(runnerAs(ownerUid));
    await expect(svc.create({ ...base(), poNumber: 'PO-FIN3-2' }))
      .rejects.toBeInstanceOf(DuplicateActivePoError);
  });

  it('supersede frees the slot; a new ACTIVE then succeeds', async () => {
    const svc = createSpendAuthService(runnerAs(ownerUid));
    const existing = (await svc.list(teamId, { status: 'active' }))[0];
    const sup = await svc.supersede(teamId, existing.id);
    expect(sup.status).toBe('superseded');
    const fresh = await svc.create({ ...base(), poNumber: 'PO-FIN3-3' });
    expect(fresh.status).toBe('active');
  });

  it('denies a member without purchase_orders.manage with the TYPED permission error', async () => {
    const svc = createSpendAuthService(runnerAs(memberUid));
    await expect(svc.create({ ...base(), poNumber: 'PO-FIN3-4' }))
      .rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('refuses the exhausted transition — Q-08 boundary held in code', async () => {
    const svc = createSpendAuthService(runnerAs(ownerUid));
    const active = (await svc.list(teamId, { status: 'active' }))[0];
    await expect(svc.update({ accountId: teamId, id: active.id, status: 'exhausted' as any }))
      .rejects.toThrow(); // zod refuses the value before the service even looks
  });

  it('refuses reviving a superseded authorisation', async () => {
    const svc = createSpendAuthService(runnerAs(ownerUid));
    const sup = (await svc.list(teamId, { status: 'superseded' }))[0];
    await expect(svc.update({ accountId: teamId, id: sup.id, status: 'active' }))
      .rejects.toBeInstanceOf(InvalidTransitionError);
  });
});

if (!DBNAME) {
  describe('AT-FIN-003 integration', () => {
    it.skip('SKIPPED: set TRIZEL_TEST_DB to the baseline clone to run', () => {});
  });
}
