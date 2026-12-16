/**
 * TRZ-178 · the two moves the finance services make on an LR's status, against the real schema, as
 * a real authenticated finance seat (RLS + has_permission in force, never service-role).
 *
 *   invoice issue          delivered | pod_received -> invoiced     (invoiceService.issue)
 *   full credit note       invoiced -> delivered | pod_received     (creditNoteService.issue)
 *
 * Until TRZ-178 both were bare UPDATEs outside lrStateMachine.ts. They now go through
 * transitionLrStatus() on the billing path, which this file proves end to end: the status that
 * lands, the history the events carry, the state a reversal returns each LR to, and that a move the
 * billing path does not contain is refused with nothing written.
 *
 * Requires a clean-room database with scripts/seed-demo.sql applied (TRIZEL_TEST_DB); skips loudly
 * otherwise. Everything runs inside one transaction that is rolled back.
 *
 * FIXTURES · this file creates its OWN two customers and eight LRs inside the transaction, so it
 * touches no seeded LR and no seeded purchase order. One customer bills on delivery (a
 * customer-scoped invoice.trigger, ASM-06) and one on POD (the tenant default).
 *
 *   customer "del" (bills on delivery)        customer "pod" (bills on POD)
 *     D1  delivered      individual              P1  pod_received  individual
 *     D2  pod_received   individual              P2  delivered     (refused: not at its trigger)
 *     D3  delivered      consolidated            P3  pod_received  (closed after billing)
 *     D4  pod_received   consolidated
 *     D5  delivered      (moved away mid-issue)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import type { QueryRunner } from '../src/spendAuthService.js';
import { createInvoiceService, LrNotEligibleError, DuplicateConsolidatedInvoiceError, NoEligibleLrsError } from '../src/invoiceService.js';
import { createCreditNoteService } from '../src/creditNoteService.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string, meena: string, custDel: string, custPod: string;
let periodDay: string;
let recentAt: Date;
let thirdId = '';
const lr: Record<'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7' | 'P1' | 'P2' | 'P3', string> = {} as never;
const LR_NUMBER = { D1: '995101', D2: '995102', D3: '995103', D4: '995104', D5: '995105', P1: '995106', P2: '995107', P3: '995108', D6: '995109', D7: '995110' } as const;
const lrNumber = (k: keyof typeof LR_NUMBER): string => `BLIS/MAA/26/${LR_NUMBER[k]}`;
const invoiceOf: Record<string, { id: string; number: string }> = {};

/** One statement as an authenticated user: claims + role, savepoint so an expected error is observable. */
function runnerAs(uid: string): QueryRunner {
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
const asMeena: QueryRunner = (sql, params) => runnerAs(meena)(sql, params);
const invoices = () => createInvoiceService(asMeena);
const creditNotes = () => createCreditNoteService(asMeena);

const statusOf = async (id: string): Promise<string> =>
  (await client.query(`select status::text as s from public.house_records where id = $1`, [id])).rows[0].s;

/** Events of one type for one entity since the transaction began. */
async function events(entityId: string, type: string) {
  return (await client.query(
    `select event_type, payload from public.domain_events where entity_id = $1 and event_type = $2 order by id`,
    [entityId, type])).rows;
}

async function insertLr(key: keyof typeof LR_NUMBER, customerId: string, status: 'delivered' | 'pod_received', at: Date) {
  const id = (await client.query(
    `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, mode, payment_mode,
       status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at, pod_received_at)
     values ($1,$2,$3,'LRB Consignor','LRB Consignee','air_d2d','to_be_billed',$4::public.lr_status,'Tamil Nadu','Karnataka',1,50,50,
             $5::timestamptz, case when $4 = 'pod_received' then $5::timestamptz else null end)
     returning id`, [teamId, lrNumber(key), customerId, status, at])).rows[0].id as string;
  await client.query(
    `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
     values ($1,$2,1,'FREIGHT','Air freight','996531',false,50,'KG',7200,360000),
            ($1,$2,2,'MATHADI','Mathadi',null,true,1,'SHIPMENT',15000,15000)`, [teamId, id]);
  lr[key] = id;
}

d('TRZ-178 · invoice issue and full credit-note reversal move the LR through the state guard', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');

    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username='meena'`)).rows[0].user_id;

    // Two customers of this suite's own. Each needs its own customer account (customer_relationships is
    // unique on lsp + customer account), and neither has a purchase order, so issuing draws nothing down.
    for (const [key, code] of [['del', 'LRB-DEL'], ['pod', 'LRB-POD']] as const) {
      const acct = (await client.query(`select tests.create_supabase_user($1, $2) as id`, [`lrb_${key}`, `lrb.${key}@svaan.local`])).rows[0].id;
      const id = (await client.query(
        `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
         values ($1,$2,$3,$4) returning id`, [teamId, acct, `LRB ${key} Customer`, code])).rows[0].id as string;
      if (key === 'del') custDel = id; else custPod = id;
    }
    // ASM-06: "del" bills on delivery through a customer-scoped invoice.trigger; "pod" keeps the tenant's POD default.
    await client.query(
      `insert into public.tenant_config (account_id, key, value) values ($1, $2, '"delivered"'::jsonb)
       on conflict (account_id, key) do update set value = excluded.value`,
      [teamId, `customer:${custDel}:invoice.trigger`]);

    // One read of the IST calendar: the consolidated pair is dated inside `periodDay`, never earlier than
    // its start, so a run between 00:00 and 02:00 IST still finds both inside the period it bills.
    const t = (await client.query(
      `select to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day,
              greatest(now() - interval '2 hours',
                       (to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD')::timestamp at time zone 'Asia/Kolkata')) as recent,
              now() - interval '3 days' as older`)).rows[0];
    periodDay = t.day;
    recentAt = t.recent;

    await insertLr('D1', custDel, 'delivered', t.older);
    await insertLr('D2', custDel, 'pod_received', t.older);
    await insertLr('D3', custDel, 'delivered', t.recent);
    await insertLr('D4', custDel, 'pod_received', t.recent);
    await insertLr('D5', custDel, 'delivered', t.older);
    await insertLr('P1', custPod, 'pod_received', t.older);
    await insertLr('P2', custPod, 'delivered', t.older);
    await insertLr('P3', custPod, 'pod_received', t.older);
  }, 60_000);

  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  /** Draft and issue an individual invoice for one LR; remember it under `key`. */
  async function billIndividually(key: keyof typeof LR_NUMBER) {
    const draft = await invoices().generateIndividual({ accountId: teamId, lrId: lr[key] });
    const { invoice } = await invoices().issue({ accountId: teamId, invoiceId: draft.id });
    expect(invoice.status).toBe('issued');
    invoiceOf[key] = { id: invoice.id, number: invoice.invoice_number };
    return invoice;
  }

  /* ───────────────────────────────────────── invoice issue ───────────────────────────────────────── */

  describe('invoice issue', () => {
    it('a DELIVERED LR is invoiced on delivery for a tenant that bills on delivery: delivered -> invoiced, on the billing path', async () => {
      expect(await statusOf(lr.D1)).toBe('delivered');
      const inv = await billIndividually('D1');

      expect(await statusOf(lr.D1)).toBe('invoiced');
      const [ev, ...rest] = await events(lr.D1, 'LR_INVOICED');
      expect(rest).toHaveLength(0);
      expect(ev.payload).toMatchObject({
        invoice_id: inv.id, invoice_number: inv.invoice_number, lr_number: lrNumber('D1'),
        from: 'delivered', to: 'invoiced', transition_reason: 'invoice_issued', invoice_trigger: 'delivered',
      });
      expect(ev.payload.note).toContain(inv.invoice_number);
    });

    it('an LR that is already POD received is invoiced from there for the same tenant: pod_received -> invoiced', async () => {
      expect(await statusOf(lr.D2)).toBe('pod_received');
      await billIndividually('D2');

      expect(await statusOf(lr.D2)).toBe('invoiced');
      const [ev] = await events(lr.D2, 'LR_INVOICED');
      expect(ev.payload).toMatchObject({ from: 'pod_received', to: 'invoiced', transition_reason: 'invoice_issued', invoice_trigger: 'delivered' });
    });

    it('a tenant that bills on POD invoices a POD-received LR: pod_received -> invoiced, the edge the chain already had', async () => {
      await billIndividually('P1');

      expect(await statusOf(lr.P1)).toBe('invoiced');
      const [ev] = await events(lr.P1, 'LR_INVOICED');
      expect(ev.payload).toMatchObject({ from: 'pod_received', to: 'invoiced', transition_reason: 'invoice_issued', invoice_trigger: 'pod_received' });
    });

    it('and the skip is closed to it: a DELIVERED LR of that tenant is refused before anything is written', async () => {
      await expect(invoices().generateIndividual({ accountId: teamId, lrId: lr.P2 })).rejects.toBeInstanceOf(LrNotEligibleError);
      expect(await statusOf(lr.P2)).toBe('delivered');
      expect(await events(lr.P2, 'LR_INVOICED')).toHaveLength(0);
    });

    it('a consolidated invoice moves each LR along its own edge: delivered -> invoiced and pod_received -> invoiced in one issue', async () => {
      const draft = await invoices().generateConsolidated({ accountId: teamId, customerId: custDel, periodStart: periodDay, periodEnd: periodDay });
      expect(draft.lrs.map((l: any) => l.lr_number).sort()).toEqual([lrNumber('D3'), lrNumber('D4')]);
      const { invoice } = await invoices().issue({ accountId: teamId, invoiceId: draft.id });
      invoiceOf.consolidated = { id: invoice.id, number: invoice.invoice_number };

      expect(await statusOf(lr.D3)).toBe('invoiced');
      expect(await statusOf(lr.D4)).toBe('invoiced');
      expect((await events(lr.D3, 'LR_INVOICED'))[0].payload).toMatchObject({ from: 'delivered', to: 'invoiced' });
      expect((await events(lr.D4, 'LR_INVOICED'))[0].payload).toMatchObject({ from: 'pod_received', to: 'invoiced' });
    });

    it('an illegal jump is still refused: an LR that moved away between the eligibility check and the write is not overwritten', async () => {
      const draft = await invoices().generateIndividual({ accountId: teamId, lrId: lr.D5 });
      await client.query('savepoint lr_race');
      // The eligibility check has passed by the time the invoice number is drawn. Move the LR then, as another
      // session could, and let the writer find it somewhere an invoice cannot take it from.
      const racing = createInvoiceService(async (sql, params) => {
        if (/next_invoice_seq/.test(sql)) await client.query(`update public.house_records set status = 'arrived' where id = $1`, [lr.D5]);
        return asMeena(sql, params);
      });
      await expect(racing.issue({ accountId: teamId, invoiceId: draft.id }))
        .rejects.toThrow(new RegExp(`LR ${lrNumber('D5')} is arrived; it cannot become invoiced\\. \\(illegal transition`));
      // the caller's transaction is what undoes the half-finished issue; here that is the savepoint
      await client.query('rollback to savepoint lr_race');

      expect((await invoices().get(teamId, draft.id)).status).toBe('draft');
      expect(await statusOf(lr.D5)).toBe('delivered');
      expect(await events(lr.D5, 'LR_INVOICED')).toHaveLength(0);
    });
  });

  /* ─────────────────────────────────── full credit-note reversal ─────────────────────────────────── */

  describe('full credit-note reversal', () => {
    async function reverseInFull(invoiceId: string) {
      const cn = await creditNotes().generateFull({ accountId: teamId, customerInvoiceId: invoiceId, reasonCode: 'rate_error', reason: 'TRZ-178 fixture' });
      expect(cn.scope).toBe('full');
      return creditNotes().issue({ accountId: teamId, creditNoteId: cn.id });
    }

    it('an LR billed from DELIVERED goes back to delivered, and it can be billed again', async () => {
      expect(await statusOf(lr.D1)).toBe('invoiced');
      const out = await reverseInFull(invoiceOf.D1!.id);

      expect(await statusOf(lr.D1)).toBe('delivered');
      expect(out.lrs_released).toEqual([{ id: lr.D1, lr_number: lrNumber('D1'), status: 'delivered' }]);
      const [ev] = await events(lr.D1, 'LR_BILLING_REVERSED');
      expect(ev.payload).toMatchObject({
        invoice_id: invoiceOf.D1!.id, lr_number: lrNumber('D1'), from: 'invoiced', to: 'delivered',
        transition_reason: 'credit_note_reversal', status_after: 'delivered',
      });
      expect(ev.payload.note).toContain(invoiceOf.D1!.number);

      // billable again, from the state it was returned to
      const again = await invoices().generateIndividual({ accountId: teamId, lrId: lr.D1 });
      expect(again.status).toBe('draft');
    });

    it('an LR billed from POD RECEIVED goes back to pod_received, not to delivered', async () => {
      const out = await reverseInFull(invoiceOf.D2!.id);

      expect(await statusOf(lr.D2)).toBe('pod_received');
      expect(out.lrs_released).toEqual([{ id: lr.D2, lr_number: lrNumber('D2'), status: 'pod_received' }]);
      expect((await events(lr.D2, 'LR_BILLING_REVERSED'))[0].payload).toMatchObject({ from: 'invoiced', to: 'pod_received', status_after: 'pod_received' });
    });

    it('the same holds for a tenant that bills on POD', async () => {
      await reverseInFull(invoiceOf.P1!.id);
      expect(await statusOf(lr.P1)).toBe('pod_received');
    });

    it('a consolidated invoice is reversed LR by LR: each one returns to the state it was billed from', async () => {
      const out = await reverseInFull(invoiceOf.consolidated!.id);

      expect(await statusOf(lr.D3)).toBe('delivered');
      expect(await statusOf(lr.D4)).toBe('pod_received');
      expect(Object.fromEntries(out.lrs_released.map((l) => [l.lr_number, l.status]))).toEqual({
        [lrNumber('D3')]: 'delivered', [lrNumber('D4')]: 'pod_received',
      });
    });

    it('an LR that has been closed since stays closed, and the event does not claim to have moved it', async () => {
      await billIndividually('P3');
      await client.query(`update public.house_records set status = 'closed' where id = $1`, [lr.P3]);

      const out = await reverseInFull(invoiceOf.P3!.id);

      expect(await statusOf(lr.P3)).toBe('closed');
      expect(out.lrs_released).toEqual([{ id: lr.P3, lr_number: lrNumber('P3'), status: 'closed' }]);
      const [ev] = await events(lr.P3, 'LR_BILLING_REVERSED');
      expect(ev.payload).toMatchObject({ status_after: 'closed' });
      expect(ev.payload).not.toHaveProperty('transition_reason');
      expect(ev.payload).not.toHaveProperty('from');
    });
  });

  /* ───────────── re-billing a consolidated invoice after a FULL credit note (finance audit A2 P0-1) ───────────── */

  describe('re-billing a consolidated invoice after a full credit note', () => {
    const consolidateDay = () =>
      invoices().generateConsolidated({ accountId: teamId, customerId: custDel, periodStart: periodDay, periodEnd: periodDay });
    const creditedState = async (invoiceId: string) =>
      (await client.query(`select submission_status, outstanding_paise::text as o from public.ar_provision_register where customer_invoice_id = $1`, [invoiceId])).rows[0];
    let secondId = '';

    it('the released LRs are eligible again and the same customer, period and route can be consolidated a second time', async () => {
      // the earlier test reversed the first consolidated invoice in full; D3 and D4 are billable again
      expect((await creditedState(invoiceOf.consolidated!.id)).submission_status).toBe('CREDITED');
      expect(await statusOf(lr.D3)).toBe('delivered');
      expect(await statusOf(lr.D4)).toBe('pod_received');

      const draft = await consolidateDay();
      expect(draft.status).toBe('draft');
      expect(draft.id).not.toBe(invoiceOf.consolidated!.id);
      expect(draft.lrs.map((l: any) => l.lr_number).sort()).toEqual([lrNumber('D3'), lrNumber('D4')]);

      const { invoice } = await invoices().issue({ accountId: teamId, invoiceId: draft.id });
      secondId = invoice.id;
      expect(invoice.status).toBe('issued');
      expect(invoice.invoice_number).not.toBe(invoiceOf.consolidated!.number);
      expect(await statusOf(lr.D3)).toBe('invoiced');
      expect(await statusOf(lr.D4)).toBe('invoiced');
    });

    it('the first invoice still reads CREDITED, still lists the shipments it billed, and the live links belong to the second', async () => {
      const first = await creditedState(invoiceOf.consolidated!.id);
      expect(first.submission_status).toBe('CREDITED');
      expect(first.o).toBe('0');
      const links = (await client.query(
        `select customer_invoice_id, released_at is not null as released from public.invoice_lr_links
          where house_record_id = any($1::uuid[]) order by released desc, customer_invoice_id`, [[lr.D3, lr.D4]])).rows;
      expect(links.filter((l) => l.released).map((l) => l.customer_invoice_id)).toEqual([invoiceOf.consolidated!.id, invoiceOf.consolidated!.id]);
      expect(links.filter((l) => !l.released).map((l) => l.customer_invoice_id)).toEqual([secondId, secondId]);
      expect((await invoices().get(teamId, invoiceOf.consolidated!.id)).lrs).toHaveLength(2);
    });

    it('two LIVE consolidated invoices for one customer, period and route are still impossible, drafted by the service or inserted raw', async () => {
      await insertLr('D6', custDel, 'delivered', recentAt);
      await expect(consolidateDay()).rejects.toBeInstanceOf(DuplicateConsolidatedInvoiceError);

      // the service is not the only door: a direct insert is refused by the database with the constraint's own name
      const live = (await client.query(
        `select account_id, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type::text as gst_type
           from public.customer_invoices where id = $1`, [secondId])).rows[0];
      await client.query('savepoint raw_dup');
      await expect(client.query(
        `insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
         values ($1,'consolidated','draft',$2,$3,$4,$5,$6,$7,$8::public.gst_type)`,
        [live.account_id, live.billing_customer_id, live.period_start, live.period_end, live.origin_state, live.destination_state, live.place_of_supply, live.gst_type]))
        .rejects.toMatchObject({ code: '23505', constraint: 'customer_invoices_one_consolidated_per_period' });
      await client.query('rollback to savepoint raw_dup');
    });

    it('a PARTIAL credit note does not free the slot: the invoice still stands, so a second consolidated invoice is still refused', async () => {
      const creditable = await creditNotes().creditable(teamId, secondId);
      const freight = creditable.lines.find((l: any) => l.charge_code === 'FREIGHT')!;
      const cn = await creditNotes().generatePartial({
        accountId: teamId, customerInvoiceId: secondId, reasonCode: 'rate_error', reason: 'partial only',
        lines: [{ invoiceLineId: freight.invoice_line_id, taxablePaise: 1000 }],
      });
      await creditNotes().issue({ accountId: teamId, creditNoteId: cn.id });

      expect((await creditedState(secondId)).submission_status).not.toBe('CREDITED');
      await expect(consolidateDay()).rejects.toBeInstanceOf(DuplicateConsolidatedInvoiceError);
      expect(await statusOf(lr.D3)).toBe('invoiced');           // the partial note released nothing
    });

    it('a DRAFT full credit note does not free it either; only the ISSUED one does, and then the slot is free exactly once more', async () => {
      const cn = await creditNotes().generateFull({ accountId: teamId, customerInvoiceId: secondId, reasonCode: 'duplicate_invoice', reason: 'second reversal' });
      await expect(consolidateDay()).rejects.toBeInstanceOf(DuplicateConsolidatedInvoiceError);
      await creditNotes().issue({ accountId: teamId, creditNoteId: cn.id });

      expect((await creditedState(secondId)).submission_status).toBe('CREDITED');
      const third = await consolidateDay();
      expect(third.lrs.map((l: any) => l.lr_number).sort()).toEqual([lrNumber('D3'), lrNumber('D4'), lrNumber('D6')]);
      await invoices().issue({ accountId: teamId, invoiceId: third.id });
      thirdId = third.id;
      // and with the third live and nothing left unbilled, there is nothing to consolidate
      await expect(consolidateDay()).rejects.toBeInstanceOf(NoEligibleLrsError);
    });
  });

  /* ───────── a credit note can be neither forged nor undone to defeat the slot (review of dom131; dom134 seals it) ───────── */

  describe('the slot cannot be freed by a forged credit note, or re-taken by undoing a real one', () => {
    const consolidateDay = () =>
      invoices().generateConsolidated({ accountId: teamId, customerId: custDel, periodStart: periodDay, periodEnd: periodDay });
    const liveOnSlot = async () => Number((await client.query(
      `select count(*)::int as c from public.customer_invoices o
        where o.kind = 'consolidated' and o.status <> 'cancelled' and o.billing_customer_id = $1 and o.period_start = $2::date
          and not exists (select 1 from public.credit_notes cn where cn.customer_invoice_id = o.id and cn.scope = 'full' and cn.status = 'issued')`,
      [custDel, periodDay])).rows[0].c);

    it('a zero-money, issued, scope-full credit note cannot be INSERTED, so it cannot free the slot (service path: a draft one cannot be issued either)', async () => {
      await insertLr('D7', custDel, 'delivered', recentAt);
      expect(await liveOnSlot()).toBe(1);
      await expect(consolidateDay()).rejects.toBeInstanceOf(DuplicateConsolidatedInvoiceError);

      const third = (await client.query(
        `select account_id, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type::text as gst_type
           from public.customer_invoices where id = $1`, [thirdId])).rows[0];
      // raw: straight into the table as the finance seat, already issued, nothing credited
      await expect(asMeena(
        `insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, origin_state, destination_state,
           place_of_supply, gst_type, credit_note_number, credit_note_date, financial_year, issued_at)
         values ($1,$2,$3,'issued','full','other',$4,$5,$6,$7::public.gst_type,'PHANTOM/RAW',current_date,'2026-27',now())`,
        [third.account_id, thirdId, third.billing_customer_id, third.origin_state, third.destination_state, third.place_of_supply, third.gst_type]))
        .rejects.toMatchObject({ code: 'FN015' });
      // service: write a zero-money DRAFT (allowed, it is only a draft) and ask the service to issue it
      const draftId = (await asMeena(
        `insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, origin_state, destination_state,
           place_of_supply, gst_type)
         values ($1,$2,$3,'draft','full','other',$4,$5,$6,$7::public.gst_type) returning id`,
        [third.account_id, thirdId, third.billing_customer_id, third.origin_state, third.destination_state, third.place_of_supply, third.gst_type])).rows[0].id;
      await expect(creditNotes().issue({ accountId: teamId, creditNoteId: draftId })).rejects.toMatchObject({ code: 'FN017' });

      expect(await liveOnSlot()).toBe(1);
      await expect(consolidateDay()).rejects.toBeInstanceOf(DuplicateConsolidatedInvoiceError);
    });

    it('the issued full credit note that freed the slot can be neither CANCELLED nor DELETED, nor its lines touched', async () => {
      const cn = (await client.query(
        `select id from public.credit_notes where customer_invoice_id = $1 and scope = 'full' and status = 'issued'`, [invoiceOf.consolidated!.id])).rows[0];
      await expect(asMeena(`update public.credit_notes set status = 'cancelled', cancelled_at = now() where id = $1`, [cn.id]))
        .rejects.toMatchObject({ code: 'FN015' });
      await expect(asMeena(`delete from public.credit_notes where id = $1`, [cn.id])).rejects.toMatchObject({ code: 'FN016' });
      await expect(asMeena(`delete from public.credit_note_lines where credit_note_id = $1`, [cn.id])).rejects.toMatchObject({ code: 'FN016' });
      await expect(asMeena(`update public.credit_note_lines set taxable_paise = 0 where credit_note_id = $1`, [cn.id])).rejects.toMatchObject({ code: 'FN015' });

      // the first invoice is still reversed in full, and the customer is not owed twice
      const first = (await client.query(
        `select submission_status, outstanding_paise::text as o from public.ar_provision_register where customer_invoice_id = $1`, [invoiceOf.consolidated!.id])).rows[0];
      expect(first).toEqual({ submission_status: 'CREDITED', o: '0' });
      expect(await liveOnSlot()).toBe(1);
    });
  });
});
