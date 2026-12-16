/**
 * What the demo seed promises about document numbers and the receivables flag (22 Oct 2026). Needs a FRESHLY SEEDED database
 * (scripts/seed-demo.sql): a database seeded before this change carries the old BLIS/INV/{fy}/{seq5} series and fails here, correctly.
 *
 *   - Broekman invoices BLI/{fy}/{seq6}, credit notes BLC/{fy}/{seq6}; the other demo tenant OTH/{fy}/{seq6} and OTC/{fy}/{seq6}
 *   - every seeded invoice and credit note number is a legal GST document number (at most 16 characters)
 *   - the counters continue after the highest seeded number, so the next number issued is not a duplicate of a seeded one
 *   - finance.receivables_in_trizel is FALSE for Broekman (OQ-061: receivables stay in CargoWise One) and TRUE for the other tenant
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { documentNumberProblem, formatInvoiceNumber } from '../src/invoiceNumber.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);
let client: Client;
let team = '', other = '';
const cfg = async (acct: string, key: string) =>
  (await client.query(`select value from public.tenant_config where account_id = $1 and key = $2`, [acct, key])).rows[0]?.value;

d('the demo seed: document series, counters and the receivables flag', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    team = (await client.query(`select id from public.accounts where slug = 'broekman-demo'`)).rows[0].id;
    other = (await client.query(`select id from public.accounts where slug = 'other-lsp-demo'`)).rows[0].id;
  });
  afterAll(async () => { if (client) await client.end(); });

  it('Broekman and the other demo tenant have their own 16-character series', async () => {
    expect(await cfg(team, 'invoice.number_format')).toBe('BLI/{fy}/{seq6}');
    expect(await cfg(team, 'credit_note.number_format')).toBe('BLC/{fy}/{seq6}');
    expect(await cfg(other, 'invoice.number_format')).toBe('OTH/{fy}/{seq6}');
    expect(await cfg(other, 'credit_note.number_format')).toBe('OTC/{fy}/{seq6}');
  });

  it('every seeded invoice and credit note number is a legal GST number, in the tenant\'s own series', async () => {
    const inv = (await client.query(`select account_id, invoice_number from public.customer_invoices where invoice_number is not null`)).rows;
    const cn = (await client.query(`select account_id, credit_note_number from public.credit_notes where credit_note_number is not null`)).rows;
    expect(inv.length, 'the seed issues invoices').toBeGreaterThanOrEqual(10);
    expect(cn.length, 'and one credit note').toBeGreaterThanOrEqual(1);
    for (const r of inv) {
      expect(documentNumberProblem(r.invoice_number), r.invoice_number).toBeNull();
      expect(r.invoice_number.length, r.invoice_number).toBeLessThanOrEqual(16);
      if (r.account_id === team) expect(r.invoice_number).toMatch(/^BLI\/26-27\/\d{6}$/);
      if (r.account_id === other) expect(r.invoice_number).toMatch(/^OTH\/26-27\/\d{6}$/);
    }
    for (const r of cn) {
      expect(documentNumberProblem(r.credit_note_number), r.credit_note_number).toBeNull();
      if (r.account_id === team) expect(r.credit_note_number).toMatch(/^BLC\/26-27\/\d{6}$/);
      if (r.account_id === other) expect(r.credit_note_number).toMatch(/^OTC\/26-27\/\d{6}$/);
    }
    // the same sequence values as before: 09001-09010 became 009001-009010, and the credit note 09001 became 009001. Suites that run
    // before this one may have issued more invoices since (they continue at 009011), so the seeded block is checked as a block.
    const numbers = new Set(inv.filter((r) => r.account_id === team).map((r) => r.invoice_number));
    for (let k = 9001; k <= 9010; k++) expect(numbers.has(`BLI/26-27/${String(k).padStart(6, '0')}`), `seeded invoice ${k}`).toBe(true);
    for (const num of numbers) expect(Number(num.slice(-6)), `${num} is either seeded (9001-9010) or issued after the counter (9011+), never below the block`).toBeGreaterThanOrEqual(9001);
    expect(cn.filter((r) => r.account_id === team).map((r) => r.credit_note_number)).toContain('BLC/26-27/009001');
  });

  /* ORDER-INDEPENDENT. A suite that issues an invoice (docRoutes, invoiceService when it commits) moves the counter on, so this must not
   * pin it at the seeded value: it asserts the two things a missing or wrong counter block breaks. (1) The counter row EXISTS and is at
   * least the highest seeded sequence (9010 invoices, 9001 credit notes): delete the seed's counter block and there is no row, or a row
   * that restarted at a small number, and this fails. (2) No issued number of FY 2026-27 is ABOVE the counter: a counter behind the
   * numbers already issued is how the next issue would hand out a duplicate. */
  it('the counters are at least the highest seeded number and not behind any issued number (so the next invoice is 009011 or later, the next credit note 009002 or later)', async () => {
    const inv = (await client.query(`select last_seq from public.invoice_number_counters where account_id = $1 and financial_year = '2026-27'`, [team])).rows[0];
    const cn = (await client.query(`select last_seq from public.credit_note_number_counters where account_id = $1 and financial_year = '2026-27'`, [team])).rows[0];
    expect(inv, 'the seed must create the 2026-27 invoice counter (seed-demo-fin2.sql)').toBeTruthy();
    expect(cn, 'the seed must create the 2026-27 credit-note counter (seed-demo-fin2.sql)').toBeTruthy();
    expect(Number(inv.last_seq)).toBeGreaterThanOrEqual(9010);
    expect(Number(cn.last_seq)).toBeGreaterThanOrEqual(9001);

    const highest = async (table: string, col: string, prefix: string) => {
      const rows = (await client.query(`select ${col} as n from public.${table} where account_id = $1 and ${col} like $2`, [team, `${prefix}/26-27/%`])).rows;
      return rows.reduce((m: number, r: { n: string }) => Math.max(m, Number(r.n.split('/').pop())), 0);
    };
    expect(await highest('customer_invoices', 'invoice_number', 'BLI'), 'an issued invoice number is above the counter').toBeLessThanOrEqual(Number(inv.last_seq));
    expect(await highest('credit_notes', 'credit_note_number', 'BLC'), 'an issued credit-note number is above the counter').toBeLessThanOrEqual(Number(cn.last_seq));

    expect(formatInvoiceNumber('BLI/{fy}/{seq6}', { invoiceDate: '2026-08-22', seq: Number(inv.last_seq) + 1 }).length).toBeLessThanOrEqual(16);
    expect(formatInvoiceNumber('BLC/{fy}/{seq6}', { invoiceDate: '2026-08-22', seq: Number(cn.last_seq) + 1 }).length).toBeLessThanOrEqual(16);
  });

  it('finance.receivables_in_trizel is FALSE for Broekman (receivables stay in CargoWise One, OQ-061) and TRUE for the other demo tenant', async () => {
    expect(await cfg(team, 'finance.receivables_in_trizel')).toBe(false);
    expect(await cfg(other, 'finance.receivables_in_trizel')).toBe(true);
  });
});
