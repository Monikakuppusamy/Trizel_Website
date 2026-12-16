/**
 * AT-FIN-004 harness bridge · serves the built register UI and exposes the
 * REAL spendAuthService over HTTP, executed as a REAL authenticated session
 * against the baseline clone. No mocks anywhere in the data path.
 */
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const DB = process.env.TRIZEL_TEST_DB;
if (!DB) { console.error('TRIZEL_TEST_DB required'); process.exit(1); }

// DATE columns must stay plain 'YYYY-MM-DD' strings: the default parser turns
// them into JS Dates at UTC midnight, which renders as the PREVIOUS day 18:30
// in IST. OID 1082 = DATE.
pg.types.setTypeParser(1082, (v) => v);

const client = new pg.Client({ database: DB });
await client.connect();

// ── fixtures: committed (state must survive across HTTP calls) ──────────────
let ownerUid, teamId, customerId;
{
  const u = await client.query(`select id from auth.users where email='fin4_owner@test.com'`);
  if (u.rows[0]) {
    ownerUid = u.rows[0].id;
    teamId = (await client.query(`select makerkit.get_account_id_by_slug('fin4team') as id`)).rows[0].id;
    customerId = (await client.query(`select id from public.customer_relationships where customer_code='FIN4-1'`)).rows[0].id;
  } else {
    ownerUid = (await client.query(`select tests.create_supabase_user('fin4_owner','fin4_owner@test.com') as id`)).rows[0].id;
    await client.query(`select public.create_team_account('Fin4Team'::text, $1::uuid)`, [ownerUid]);
    teamId = (await client.query(`select makerkit.get_account_id_by_slug('fin4team') as id`)).rows[0].id;
    await client.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1,$2,'owner') on conflict do nothing`, [ownerUid, teamId]);
    customerId = (await client.query(
      `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
       values ($1,$1,'Broekman-shaped Test Customer','FIN4-1') returning id`, [teamId])).rows[0].id;
  }
  console.log('fixtures ready', { teamId, customerId });
}

// ── the same session discipline the integration tests proved ────────────────
async function runAs(uid, sql, params) {
  await client.query(`select set_config('request.jwt.claims', $1, false)`,
    [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
  await client.query(`set role authenticated`);
  try { return await client.query(sql, params); }
  finally { await client.query(`reset role`); }
}

// service, loaded from the SAME source the integration tests exercised
const { createSpendAuthService, DuplicateActivePoError, PermissionDeniedError } =
  await import('../domain/src/spendAuthService.ts').catch(async () => {
    // node can't import .ts — use the tsx-free fallback: re-implement runner call via esbuild? No:
    throw new Error('needs tsx loader');
  });

const svc = createSpendAuthService((sql, params) => runAs(ownerUid, sql, params));

const server = http.createServer(async (req, res) => {
  const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  try {
    if (req.url === '/api/customers') {
      const r = await runAs(ownerUid, `select id, customer_name from public.customer_relationships where lsp_account_id=$1`, [teamId]);
      return json(200, r.rows);
    }
    if (req.url === '/api/spend-auths' && req.method === 'GET') {
      return json(200, await svc.list(teamId));
    }
    if (req.url === '/api/spend-auths' && req.method === 'POST') {
      let b = ''; req.on('data', (c) => b += c);
      req.on('end', async () => {
        try {
          const input = JSON.parse(b);
          const row = await svc.create({ ...input, accountId: teamId });
          json(201, row);
        } catch (e) {
          if (e instanceof DuplicateActivePoError) return json(409, { code: 'duplicate_active_po', message: e.message });
          if (e instanceof PermissionDeniedError) return json(403, { code: 'permission_denied', message: e.message });
          if (e?.name === 'ZodError') return json(400, { code: 'validation', message: e.issues?.[0]?.message ?? 'Invalid input' });
          console.error(e); json(500, { code: 'internal', message: String(e?.message ?? e) });
        }
      });
      return;
    }
    // static
    const path = req.url === '/' ? '/index.html' : req.url;
    const file = join(here, 'dist', path.split('?')[0]);
    if (existsSync(file) && !file.includes('..')) {
      const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : 'text/plain';
      res.writeHead(200, { 'content-type': type }); return res.end(readFileSync(file));
    }
    json(404, { error: 'not found' });
  } catch (e) { console.error(e); json(500, { error: String(e) }); }
});
server.listen(8907, () => console.log('PO register harness on http://localhost:8907'));
