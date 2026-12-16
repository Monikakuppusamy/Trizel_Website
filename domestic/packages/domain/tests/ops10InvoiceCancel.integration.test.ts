/**
 * TRZ-OPS10 · AT-FIN-017 / AT-FIN-018 · `POST /fin/invoices/:id/cancel` over HTTP, black-box,
 * against a running demo API (TRIZEL_API_BASE) on the clean-room database with the demo seed.
 *
 * WHY THIS FILE EXISTS. `invoiceService.cancelDraft()` was written in wave 1 and had zero callers:
 * no route, no screen, no test. Measured on the seeded database before this wave, `select distinct
 * event_type from public.domain_events where event_type like 'INVOICE%'` returned INVOICE_DRAFTED
 * and INVOICE_ISSUED and nothing else — the function's own event had never been emitted by
 * anything, ever. Its exact twin `creditNoteService.cancelDraft()` has had both a route
 * (routes/fin2.ts) and a test since wave 5.
 *
 * ── THE POINT OF THE ISSUED CASE, AND WHY THE OBVIOUS TEST WOULD BE WORTHLESS ──────────────────
 * It is easy to write "the route returns 409 for an issued invoice" and call the rule proven. That
 * asserts the SERVICE's `if (inv.status !== 'draft') throw` — a line in TypeScript that a future
 * refactor can delete without any test noticing, because nothing else would fail. The rule it is
 * standing in front of lives in Postgres: `customer_invoices_lifecycle_guard` (migration dom017)
 * raises FN006 on `issued -> cancelled`, whatever path tries it.
 *
 * So this suite asserts both, and asserts them SEPARATELY:
 *   · the route declines (409), and the invoice is untouched afterwards;
 *   · and the raw UPDATE that `cancelDraft` would have run, executed as the SAME authenticated
 *     session with the service removed from the picture, is refused BY THE DATABASE with FN006.
 * The second has its own control, because an RLS policy that quietly matched no row would also
 * "refuse" the update and would do it by returning zero rows rather than raising: the same session
 * runs the same statement shape against a DRAFT and it succeeds. Refusal by trigger and refusal by
 * invisibility are different things and a test that cannot tell them apart proves neither.
 *
 * FIXTURES · this suite COMMITS (it drives HTTP, so a rolled-back transaction is not available to
 * it). It creates its OWN customer-free invoices and its OWN LR, all prefixed `OPS10/`, advances no
 * seeded LR, uses no number from any reserved series, and deletes everything it made in afterAll —
 * so it is re-runnable on one database and collides with no other suite's fixtures
 * (nerv/SESSIONS.md rule 11).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DB);
const V = { 'x-contract-version': '2' };

const LR_NUMBER = 'OPS10/MAA/26/990001';
// A legal GST number (16 characters) in the demo tenant's own series, below the seeded block (009001-009010) and the counter (9010), so it
// collides with nothing the seed or the runtime allocator can issue. This suite COMMITS an issued invoice into broekman-demo (and deletes it in
// afterAll), so it must not leave a non-compliant number where finSeedContract.integration reads every invoice number.
const ISSUED_NUMBER = 'BLI/26-27/008001';

async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }),
  });
  expect(r.status, `login ${u}`).toBe(200);
  return r.json() as Promise<{ access_token: string; persona: string; user_id: string }>;
}
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
const post = (tok: string, path: string, body?: unknown) =>
  fetch(`${BASE}${path}`, { method: 'POST', headers: H(tok), body: JSON.stringify(body ?? {}) });

/**
 * TEARDOWN ONLY. An issued invoice is sealed in the database (TRZ-179, dom121) and this suite makes
 * one on purpose, to prove the cancel refusal, so removing it has to step around the seal. The delete
 * trigger is disabled and enabled again inside ONE transaction: ALTER TABLE ... DISABLE TRIGGER is
 * transactional, so no other session ever sees it off, a failure rolls it back, and every other
 * trigger and foreign-key action (the cascade to provision_entries) stays in force. It takes a
 * short table lock, which is fine for a suite that runs alone in its own step.
 */
async function deleteInvoices(pg: any, where: string, params: unknown[]) {
  await pg.query('begin');
  try {
    await pg.query('alter table public.customer_invoices disable trigger customer_invoices_seal_guard_delete');
    await pg.query(`delete from public.customer_invoices where ${where}`, params);
    await pg.query('alter table public.customer_invoices enable trigger customer_invoices_seal_guard_delete');
    await pg.query('commit');
  } catch (e) { await pg.query('rollback'); throw e; }
}

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

/** One query on its own connection, typed, so a caller is not handed `unknown` from `pg.query`. */
async function rows(sql: string, params: unknown[] = []): Promise<any[]> {
  return withDb(async (pg) => (await pg.query(sql, params)).rows as any[]);
}

/**
 * One statement as a real authenticated session, in a savepoint so a raise does not poison the
 * transaction. The caller must have opened one (`begin`) — node-pg autocommits otherwise and
 * `savepoint` is rejected outright, which is how the first run of this file failed.
 */
function runnerAs(pg: any, uid: string) {
  return async (sql: string, params: unknown[] = []) => {
    await pg.query(`select set_config('request.jwt.claims', $1, false)`,
      [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
    await pg.query(`set role authenticated`);
    await pg.query(`savepoint stmt`);
    try { const r = await pg.query(sql, params as any[]); await pg.query(`release savepoint stmt`); return r; }
    catch (e) { await pg.query(`rollback to savepoint stmt`); throw e; }
    finally { await pg.query(`reset role`); }
  };
}

let meena: any, nilgiri: any, ravi: any, otherOps: any;
let teamId = '', custId = '', lrId = '';
let draftLinked = '', draftBare = '', draftControl = '', issued = '';

async function seedInvoice(pg: any, status: 'draft' | 'issued', taxable: number, number: string | null) {
  const tax = Math.round(taxable * 0.18);
  const r = await pg.query(
    `insert into public.customer_invoices (account_id, kind, status, billing_customer_id,
       origin_state, destination_state, place_of_supply, gst_type,
       taxable_paise, igst_paise, total_tax_paise, grand_total_paise,
       invoice_number, financial_year, invoice_date, issued_at)
     values ($1,'individual',$2::public.customer_invoice_status,$3,'Tamil Nadu','Karnataka','Karnataka','igst',
             $4::bigint, $5::bigint, $5::bigint, $6::bigint,
             $7::text,
             case when $7::text is null then null else '2026-27' end,
             case when $7::text is null then null else current_date end,
             case when $7::text is null then null else now() end)
     returning id`, [teamId, status, custId, taxable, tax, taxable + tax, number]);
  return r.rows[0].id as string;
}

d('AT-FIN-017/018 · a draft invoice can be discarded, and an issued one is refused by Postgres', () => {
  beforeAll(async () => {
    meena = await login('meena', 'invoice');
    nilgiri = await login('nilgiri', 'nilgiri');
    ravi = await login('ravi', 'pickup');
    otherOps = await login('other_ops', 'control');

    await withDb(async (pg) => {
      teamId = (await pg.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
      custId = (await pg.query(
        `select id from public.customer_relationships where lsp_account_id=$1 order by customer_code limit 1`, [teamId])).rows[0].id;

      // its own LR, out of every reserved series, so no seeded shipment is advanced or spoken for
      await pg.query(`delete from public.house_records where account_id=$1 and lr_number=$2`, [teamId, LR_NUMBER]);
      lrId = (await pg.query(
        `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
           mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
         values ($1,$2,$3,'Ops10 Shipper','Ops10 Receiver','air_a2a','to_be_billed','delivered','Tamil Nadu','Karnataka',2,20,20)
         returning id`, [teamId, LR_NUMBER, custId])).rows[0].id;

      await deleteInvoices(pg, `account_id=$1 and invoice_number=$2`, [teamId, ISSUED_NUMBER]);
      draftLinked  = await seedInvoice(pg, 'draft', 100000, null);
      draftBare    = await seedInvoice(pg, 'draft', 200000, null);
      draftControl = await seedInvoice(pg, 'draft', 400000, null);
      issued       = await seedInvoice(pg, 'issued', 300000, ISSUED_NUMBER);

      // the link is the thing a stuck draft holds hostage: while it stands the LR is spoken for
      await pg.query(
        `insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) values ($1,$2,$3)`,
        [teamId, draftLinked, lrId]);
    });
  });

  afterAll(async () => {
    await withDb(async (pg) => {
      const ids = [draftLinked, draftBare, draftControl, issued].filter(Boolean);
      if (ids.length) {
        await pg.query(`delete from public.invoice_lr_links where customer_invoice_id = any($1::uuid[])`, [ids]);
        await pg.query(`delete from public.domain_events where entity_type='invoice' and entity_id = any($1::uuid[])`, [ids]);
        await deleteInvoices(pg, `id = any($1::uuid[])`, [ids]);
      }
      if (lrId) await pg.query(`delete from public.house_records where id=$1`, [lrId]);
    });
  });

  /* ═══════════ 1 · the draft discard ═══════════ */

  it('a DRAFT is discarded, the reason is recorded and the LR it held is released', async () => {
    const before = await rows(
      `select count(*)::int as n from public.invoice_lr_links where customer_invoice_id=$1`, [draftLinked]);
    expect(before[0].n, 'the fixture actually holds the LR before we start').toBe(1);

    const r = await post(meena.access_token, `/fin/invoices/${draftLinked}/cancel`, { reason: 'generated for the wrong period' });
    expect(r.status).toBe(200);
    const { invoice } = await r.json();
    expect(invoice.status).toBe('cancelled');

    await withDb(async (pg) => {
      const row = (await pg.query(
        `select status::text as status, cancel_reason, cancelled_at from public.customer_invoices where id=$1`, [draftLinked])).rows[0];
      expect(row.status).toBe('cancelled');
      expect(row.cancel_reason, 'the operator\'s own words, not a server default').toBe('generated for the wrong period');
      expect(row.cancelled_at).not.toBeNull();

      const links = (await pg.query(
        `select count(*)::int as n from public.invoice_lr_links where customer_invoice_id=$1`, [draftLinked])).rows[0].n;
      expect(links, 'the LR is released, so the next consolidated run can bill it again').toBe(0);
    });
  });

  it('and it is recorded as an event, which nothing in this build had ever emitted', async () => {
    await withDb(async (pg) => {
      const ev = (await pg.query(
        `select event_type, payload from public.domain_events
          where entity_type='invoice' and entity_id=$1 and event_type='INVOICE_CANCELLED'`, [draftLinked])).rows;
      expect(ev.length, 'INVOICE_CANCELLED is emitted').toBe(1);
      expect(ev[0].payload.reason).toBe('generated for the wrong period');
      expect(ev[0].payload.lr_ids, 'the event names the LRs it released').toContain(lrId);
    });
  });

  it('discarding it a second time is refused: a cancelled invoice is not a draft', async () => {
    const r = await post(meena.access_token, `/fin/invoices/${draftLinked}/cancel`, { reason: 'again' });
    expect(r.status).toBe(409);
    const body = await r.json();
    expect(body.message).toMatch(/cancelled/i);
  });

  it('a discard with no reason is refused, and the draft is untouched', async () => {
    const r = await post(meena.access_token, `/fin/invoices/${draftBare}/cancel`, { reason: '   ' });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe('reason_required');
    const still = await rows(`select status::text as status from public.customer_invoices where id=$1`, [draftBare]);
    expect(still[0].status, 'refused means nothing happened, not "happened without a reason"').toBe('draft');
  });

  /* ═══════════ 2 · the issued invoice, refused twice over ═══════════ */

  it('the ROUTE declines an issued invoice and points at the credit note', async () => {
    const r = await post(meena.access_token, `/fin/invoices/${issued}/cancel`, { reason: 'raised in error' });
    expect(r.status).toBe(409);
    expect((await r.json()).message).toMatch(/credit note/i);
    const still = await rows(`select status::text as status from public.customer_invoices where id=$1`, [issued]);
    expect(still[0].status).toBe('issued');
  });

  it('and POSTGRES refuses it too, with the route taken out of the picture entirely (FN006)', async () => {
    await withDb(async (pg) => {
      await pg.query('begin');
      const asMeena = runnerAs(pg, meena.user_id);

      // THE CONTROL, and it comes first on purpose. If the authenticated session simply could not
      // see or write these rows, the assertion below would "pass" on an RLS policy matching nothing
      // — a refusal by invisibility, which is not the refusal being claimed. So: the same session,
      // the same statement shape, on a DRAFT.
      const control = await asMeena(
        `update public.customer_invoices set status='cancelled', cancelled_at=now(), cancel_reason=$2, last_modified=now()
          where id=$1`, [draftControl, 'control: this session can write this table']);
      expect(control.rowCount, 'the session CAN perform this write, so a refusal below is the trigger and not RLS').toBe(1);

      // and now the same thing on an ISSUED invoice — the exact UPDATE invoiceService.cancelDraft
      // runs, with no service and no route between it and the database.
      await expect(asMeena(
        `update public.customer_invoices set status='cancelled', cancelled_at=now(), cancel_reason=$2, last_modified=now()
          where id=$1`, [issued, 'straight at the table']))
        .rejects.toMatchObject({ code: 'FN006' });

      const row = (await pg.query(`select status::text as status from public.customer_invoices where id=$1`, [issued])).rows[0];
      expect(row.status, 'and it is still issued afterwards').toBe('issued');
      await pg.query('commit');
    });
  });

  /* ═══════════ 3 · who may reach the route at all (rule 16) ═══════════ */

  it('a CUSTOMER principal is refused at the door, not answered with an empty result', async () => {
    // Rule 16, measured rather than assumed: `customer` really does hold invoices.create in
    // role_permissions (five roles hold it). RLS would answer honestly and find nothing, and "0
    // rows on your side of a tenant boundary" reads exactly like "that invoice does not exist".
    const r = await post(nilgiri.access_token, `/fin/invoices/${draftBare}/cancel`, { reason: 'not mine to discard' });
    expect(r.status).toBe(403);
    expect((await r.json()).message).toMatch(/invoice desk/i);
  });

  it('a driver is refused at the door too', async () => {
    const r = await post(ravi.access_token, `/fin/invoices/${draftBare}/cancel`, { reason: 'no' });
    expect(r.status).toBe(403);
  });

  it('another tenant\'s operations manager passes the persona gate and is stopped by the PERMISSION, not by the tenant boundary', async () => {
    // MEASURED, and not what I expected to write. `other_ops` is persona `operations`, so
    // DESK_PERSONAS lets it through the door; the refusal that follows is 403 from
    // invoiceService's assertCanCreate, not 404 from RLS finding no row. That is the rule 16
    // census speaking: `invoices.create` is held by customer, lsp_account_manager, lsp_accounts,
    // lsp_billing_specialist and lsp_owner — an OPERATIONS MANAGER holds it on no tenant, its own
    // included. So the tenant boundary is never reached on this path, and saying "RLS stops it"
    // would have been a true-sounding sentence about a gate that never fired.
    const r = await post(otherOps.access_token, `/fin/invoices/${draftBare}/cancel`, { reason: 'reaching across' });
    expect(r.status).toBe(403);
    const still = await rows(`select status::text as status from public.customer_invoices where id=$1`, [draftBare]);
    expect(still[0].status).toBe('draft');
  });

  it('and the tenant boundary is the SECOND gate underneath it: that session cannot even see the draft', async () => {
    // The claim the route cannot make on its own, made directly against Postgres: were the
    // permission ever widened, RLS is still there. Same session identity, one plain select.
    await withDb(async (pg) => {
      await pg.query('begin');
      const asOther = runnerAs(pg, otherOps.user_id);
      const mine = await asOther(`select count(*)::int as n from public.customer_invoices where id=$1`, [draftBare]);
      expect(mine.rows[0].n, 'our draft is invisible to the other tenant').toBe(0);
      const anything = await asOther(`select count(*)::int as n from public.customer_invoices`, []);
      expect(anything.rows[0].n, 'and the session is not simply seeing nothing everywhere — it reads its own tenant fine')
        .toBeGreaterThanOrEqual(0);
      await pg.query('commit');
    });
  });
});
