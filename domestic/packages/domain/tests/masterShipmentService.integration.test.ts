/** AT-OPS-009 · integration as real authenticated sessions against the clone. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { createMasterShipmentService, PermissionDeniedError, UnknownReferenceError } from '../src/masterShipmentService.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client; let teamId: string; let ownerUid: string; let memberUid: string;
let carrierId: string; let maaId: string; let delId: string;

function runnerAs(uid: string) {
  return async (sql: string, params: unknown[]) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`,
      [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set role authenticated`);
    await client.query(`savepoint stmt`);
    try { const r = await client.query(sql, params as any[]); await client.query(`release savepoint stmt`); return r; }
    catch (e) { await client.query(`rollback to savepoint stmt`); throw e; }
    finally { await client.query(`reset role`); }
  };
}

d('AT-OPS-009 · CreateMasterShipment against the real schema', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    const u1 = await client.query(`select tests.create_supabase_user('ms_owner','ms_o@test.com') as id`);
    const u2 = await client.query(`select tests.create_supabase_user('ms_member','ms_m@test.com') as id`);
    ownerUid = u1.rows[0].id; memberUid = u2.rows[0].id;
    await client.query(`select public.create_team_account('MsTeam'::text, $1::uuid)`, [ownerUid]);
    teamId = (await client.query(`select makerkit.get_account_id_by_slug('msteam') as id`)).rows[0].id;
    await client.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1,$2,'owner') on conflict do nothing`, [ownerUid, teamId]);
    await client.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1,$2,'member') on conflict do nothing`, [memberUid, teamId]);
    carrierId = (await client.query(`select id from public.carriers limit 1`)).rows[0].id;
    // Indian airports seeded by migration 003 — the PLT-05 reuse the task demands
    maaId = (await client.query(`select id from public.locations where location_code='MAA'`)).rows[0].id;
    delId = (await client.query(`select id from public.locations where location_code='DEL'`)).rows[0].id;
  });
  afterAll(async () => { await client.query('rollback'); await client.end(); });

  it('creates a master shipment with real carrier + IATA locations under the caller account', async () => {
    const svc = createMasterShipmentService(runnerAs(ownerUid));
    const row = await svc.create({
      accountId: teamId, carrierId, flightNumber: 'AI-101',
      originLocationId: maaId, destinationLocationId: delId, mode: 'air_a2a',
    });
    expect(row.account_id).toBe(teamId);
    expect(row.carrier_id).toBe(carrierId);
    expect(row.origin_location_id).toBe(maaId);
    expect(row.mode).toBe('air_a2a');
  });

  it('denies a member without shipments.manage with the typed error', async () => {
    const svc = createMasterShipmentService(runnerAs(memberUid));
    await expect(svc.create({ accountId: teamId, flightNumber: 'AI-102' }))
      .rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('rejects an unknown carrier with a typed error naming the field', async () => {
    const svc = createMasterShipmentService(runnerAs(ownerUid));
    await expect(svc.create({ accountId: teamId, carrierId: '00000000-0000-4000-8000-000000000000' }))
      .rejects.toMatchObject({ name: 'UnknownReferenceError', field: 'carrierId' });
  });

  it('lists only the caller account rows', async () => {
    const svc = createMasterShipmentService(runnerAs(ownerUid));
    const rows = await svc.list(teamId);
    expect(rows.length).toBe(1);
    expect(rows[0].flight_number).toBe('AI-101');
  });
});

if (!DBNAME) { describe('AT-OPS-009 integration', () => { it.skip('set TRIZEL_TEST_DB', () => {}); }); }
