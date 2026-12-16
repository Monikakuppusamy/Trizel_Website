/**
 * dom131 · the one-live-consolidated-invoice rule is a TRIGGER, and a trigger that selects is only as strong as its serialisation.
 * The unique index it replaced held under any interleaving and any isolation level. These tests use TWO REAL CONNECTIONS, which no
 * single-transaction suite can, to prove the two things that make the trigger a fair replacement:
 *
 *   1. it WAITS for the per-slot advisory lock (customer_invoices_slot_lock_key) before it looks, so two concurrent writers for one
 *      slot queue and the second sees the first's committed row. Remove the `pg_advisory_xact_lock` line from the trigger and the
 *      first test fails, because the insert no longer waits (mutant M1 of the review of dom131, which used to survive every test).
 *   2. it REFUSES (FN018) when the transaction is not READ COMMITTED, because at REPEATABLE READ and SERIALIZABLE the snapshot
 *      predates the wait and both writers commit (measured by the review). Failing closed is the only honest answer.
 *
 * This file COMMITS: two connections cannot share a transaction. It writes only DRAFT consolidated invoices for a period no other
 * suite uses (March 2033) on the seeded demo tenant, and deletes them again in afterAll (a draft is deletable; an issued invoice
 * would not be, and nothing here issues one). Requires TRIZEL_TEST_DB and the seeded demo tenant; skips loudly otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

const PERIOD = { start: '2033-03-01', end: '2033-03-31' };
let acc = '', cust = '';
const clients: Client[] = [];
async function connect(): Promise<Client> {
  const c = new Client({ database: DBNAME });
  await c.connect();
  clients.push(c);
  return c;
}
const INSERT = `insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
                values ($1,'consolidated','draft',$2,$3::date,$4::date,'Tamil Nadu','Karnataka','Karnataka','igst') returning id`;
const insertArgs = () => [acc, cust, PERIOD.start, PERIOD.end];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Resolves true if the promise settles within `ms`, false if it is still pending. */
async function settlesWithin<T>(p: Promise<T>, ms: number): Promise<boolean> {
  let done = false;
  p.then(() => { done = true; }, () => { done = true; });
  await sleep(ms);
  return done;
}

async function cleanUp() {
  const c = new Client({ database: DBNAME });
  await c.connect();
  try {
    await c.query(`delete from public.customer_invoices where kind = 'consolidated' and status = 'draft' and period_start >= '2033-03-01' and period_start <= '2033-03-31'`);
  } finally { await c.end(); }
}

d('dom131 · the consolidated-slot trigger under real concurrency and at stricter isolation levels', () => {
  beforeAll(async () => {
    const c = new Client({ database: DBNAME });
    await c.connect();
    try {
      acc = (await c.query(`select id from public.accounts where slug = 'broekman-demo'`)).rows[0].id;
      cust = (await c.query(`select id from public.customer_relationships where lsp_account_id = $1 order by customer_code limit 1`, [acc])).rows[0].id;
    } finally { await c.end(); }
    await cleanUp();
  });

  afterAll(async () => {
    for (const c of clients) { try { await c.query('rollback'); } catch { /* already closed or idle */ } try { await c.end(); } catch { /* ignore */ } }
    await cleanUp();
  });

  it('an insert for a slot WAITS while another session holds that slot\'s advisory lock, and proceeds when it is released', async () => {
    const holder = await connect();
    const writer = await connect();
    await holder.query('begin');
    await holder.query(
      `select pg_advisory_xact_lock(public.customer_invoices_slot_lock_key($1,$2,$3::date,$4::date,'Tamil Nadu','Karnataka'))`, insertArgs());
    await writer.query('begin');
    const pending = writer.query(INSERT, insertArgs());
    expect(await settlesWithin(pending, 700),
      'the trigger must queue behind the slot lock; an insert that completes while the lock is held did not take it').toBe(false);

    await holder.query('commit');                                  // releases the lock
    const r = await pending;                                       // now it runs, and finds no twin
    expect(r.rows).toHaveLength(1);
    await writer.query('commit');
    expect(Number((await holder.query(
      `select count(*)::int as c from public.customer_invoices where kind = 'consolidated' and status = 'draft' and period_start = $1::date`, [PERIOD.start])).rows[0].c)).toBe(1);
    await cleanUp();
  }, 20_000);

  it('two concurrent writers for one slot: the second waits for the first to commit and is then refused with the old constraint\'s name', async () => {
    const first = await connect();
    const second = await connect();
    await first.query('begin');
    await first.query(INSERT, insertArgs());                      // takes the lock and holds it until commit
    await second.query('begin');
    const racing = second.query(INSERT, insertArgs());
    const outcome = racing.then(() => 'inserted', (e: any) => `refused:${e.code}:${e.constraint}`);
    expect(await settlesWithin(racing.catch(() => undefined), 700), 'the second writer must be waiting, not racing past').toBe(false);

    await first.query('commit');
    expect(await outcome).toBe('refused:23505:customer_invoices_one_consolidated_per_period');
    await second.query('rollback');
    expect(Number((await first.query(
      `select count(*)::int as c from public.customer_invoices where kind = 'consolidated' and status = 'draft' and period_start = $1::date`, [PERIOD.start])).rows[0].c)).toBe(1);
    await cleanUp();
  }, 20_000);

  it.each(['repeatable read', 'serializable'])('a write at %s is REFUSED (FN018), not passed through a check the snapshot cannot make', async (level) => {
    const c = await connect();
    await c.query(`begin isolation level ${level}`);
    await c.query('select 1');                                     // the snapshot is taken here, before any wait
    await expect(c.query(INSERT, insertArgs())).rejects.toMatchObject({ code: 'FN018' });
    await c.query('rollback');
    expect(Number((await c.query(
      `select count(*)::int as c from public.customer_invoices where kind = 'consolidated' and period_start = $1::date`, [PERIOD.start])).rows[0].c)).toBe(0);
  }, 20_000);

  it('the refusal says why, and READ COMMITTED (the default) is unaffected; an individual invoice is not touched at any level', async () => {
    const rr = await connect();
    await rr.query('begin isolation level repeatable read');
    await rr.query('select 1');
    await expect(rr.query(INSERT, insertArgs())).rejects.toThrow(/READ COMMITTED/);
    await rr.query('rollback');

    // an individual invoice is outside the rule, so a stricter level does not get in its way
    const ind = await connect();
    await ind.query('begin isolation level serializable');
    await ind.query('select 1');
    const r = await ind.query(
      `insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type)
       values ($1,'individual','draft',$2,'Tamil Nadu','Karnataka','Karnataka','igst') returning id`, [acc, cust]);
    expect(r.rows).toHaveLength(1);
    await ind.query('rollback');

    const rc = await connect();
    await rc.query('begin isolation level read committed');
    expect((await rc.query(INSERT, insertArgs())).rows).toHaveLength(1);
    await rc.query('rollback');
  }, 20_000);
});
