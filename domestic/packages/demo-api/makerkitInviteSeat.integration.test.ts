/**
 * The platform's invitation path, end to end into a signed session on the demo API.
 *
 * The web invites a person through the platform's own functions: public.add_invitations_to_account under the service
 * role (the server action checks the inviter's invites.manage first), then public.accept_invitation, also under the
 * service role, when the person follows the link. This suite does exactly that against the clean room's seeded
 * database, then presents a Supabase-shaped token for the new person to the running server and checks the session it
 * resolves: the invited account, the invited role, and the operations persona dom062 maps that role to.
 *
 * The SQL half (the membership, has_permission against the matrix, the persona function, an expired token) is
 * migrations/tests/plt_makerkit_invite_round_trip.test.sql. This half proves the server reads the seat the platform
 * wrote, through a real token, and that before acceptance the same token has no seat at all.
 *
 * The role is lsp_operations_manager, a seat inside the operator's own family.
 *
 * STATE. It creates ONE person (invite_ops_<sfx>) and one invitation, and deletes both in afterAll. It re-seats nobody
 * another file owns (ROLE ASSIGNMENT REGISTRY in scripts/seed-demo.sql), so it can run in any order with the others.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHmac, randomUUID } from 'node:crypto';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const SECRET = process.env.TRIZEL_TEST_JWT_SECRET;
/** Only when the server under test was given SUPABASE_URL: it then checks the issuer. */
const ISSUER = process.env.TRIZEL_TEST_SUPABASE_URL ? `${process.env.TRIZEL_TEST_SUPABASE_URL.replace(/\/+$/, '')}/auth/v1` : undefined;
const d = describe.runIf(!!BASE && !!DB && !!SECRET);

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB }); await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

/** One statement under the service role, the way the platform's server code calls these functions. */
async function asServiceRole<T>(pg: any, sql: string, args: unknown[]): Promise<T> {
  await pg.query('begin');
  try {
    await pg.query('set local role service_role');
    const r = await pg.query(sql, args);
    await pg.query('commit');
    return r.rows as T;
  } catch (error) {
    await pg.query('rollback');
    throw error;
  }
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
/** A token shaped like the one Supabase Auth issues to a signed-in user. */
function mint(sub: string, over: Record<string, unknown> = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, aal: 'aal1',
    session_id: randomUUID(), email: `${sub.slice(0, 8)}@svaan.local`, user_metadata: { name: 'Invited Ops' },
    ...(ISSUER ? { iss: ISSUER } : {}), ...over,
  };
  const data = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}`;
  return `${data}.${b64url(createHmac('sha256', SECRET!).update(data).digest())}`;
}

async function whoami(token: string): Promise<{ status: number; body: any }> {
  const r = await fetch(`${BASE}/plt/whoami`, { headers: { 'x-contract-version': '2', authorization: `Bearer ${token}` } });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

const sfx = randomUUID().slice(0, 8);
const email = `invite_ops_${sfx}@svaan.local`;
const ROLE = 'lsp_operations_manager';
let account: string, slug: string, owner: string, invitee: string | undefined;

d('the platform invite path seats an operations person the demo API reads as one', () => {
  beforeAll(async () => {
    await withDb(async (pg) => {
      // The tenant ravi works at, read rather than named, and its owner as the inviter.
      const row = (await pg.query(
        `select a.id, a.slug, a.primary_owner_user_id as owner
           from auth.users u
           join public.accounts_memberships m on m.user_id = u.id
           join public.accounts a on a.id = m.account_id
          where u.email = 'ravi@svaan.local' and m.account_role = 'lsp_driver'`)).rows[0];
      account = row.id; slug = row.slug; owner = row.owner;
      const may = (await pg.query(`select public.has_permission($1, $2, 'invites.manage') as ok`, [owner, account])).rows[0].ok;
      expect(may, 'the inviter holds invites.manage, which the server action checks before calling the platform').toBe(true);

      invitee = (await pg.query(`select tests.create_supabase_user($1, $2) as id`, [`invite_ops_${sfx}`, email])).rows[0].id;
    });
  });

  afterAll(async () => {
    await withDb(async (pg) => {
      await pg.query(`delete from public.invitations where email = $1`, [email]);
      if (!invitee) return;
      await pg.query(`delete from public.accounts_memberships where user_id = $1`, [invitee]);
      await pg.query(`delete from auth.users where id = $1`, [invitee]);   // its personal account goes with it (on delete cascade)
      const left = (await pg.query(`select count(*)::int as n from auth.users where id = $1`, [invitee])).rows[0].n;
      expect(left, 'the person this file created is gone').toBe(0);
    });
  });

  it('before the invitation is accepted, a valid token for the person has no seat', async () => {
    const r = await whoami(mint(invitee!));
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('no_domestic_seat');
  });

  it('after add_invitations_to_account and accept_invitation, the token is an operations session at the inviting company', async () => {
    const token = await withDb(async (pg) => {
      const rows = await asServiceRole<Array<{ invite_token: string; role: string }>>(pg,
        `select (i).invite_token, (i).role from unnest(public.add_invitations_to_account($1, array[row($2, $3)::public.invitation], $4)) as i`,
        [slug, email, ROLE, owner]);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.role).toBe(ROLE);
      const seated = await asServiceRole<Array<{ account: string }>>(pg,
        `select public.accept_invitation($1, $2) as account`, [rows[0]!.invite_token, invitee]);
      expect(seated[0]!.account, 'accept_invitation seats the person on the inviting account').toBe(account);
      return rows[0]!.invite_token;
    });

    const who = await whoami(mint(invitee!));
    expect(who.status).toBe(200);
    expect(who.body.user_id).toBe(invitee);
    expect(who.body.account_id).toBe(account);
    expect(who.body.platform?.account_role).toBe(ROLE);
    expect(who.body.demo_persona, 'the session persona, from trz_persona_for_role(lsp_operations_manager)').toBe('operations');
    expect(who.body.agrees).toBe(true);

    const left = await withDb(async (pg) =>
      (await pg.query(`select count(*)::int as n from public.invitations where invite_token = $1`, [token])).rows[0].n);
    expect(left, 'the invitation is consumed').toBe(0);
  });
});
