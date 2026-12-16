/**
 * TRZ-GST · AT-COM-001 · the recipient block of a tax invoice comes from COLUMNS, and a tax invoice
 * without a recipient GSTIN is refused rather than rendered blank.
 *
 * Runs against the seeded demo tenant (TRIZEL_TEST_DB); skips loudly without one. Everything is
 * inside ONE transaction that is rolled back in afterAll, so it advances no LR, issues no invoice
 * number, stores no document and moves no other suite's fixtures. It owns no LR block and needs
 * none: every claim here is about WHICH ROW the generator read, not about a shipment moving.
 *
 * What this proves that the pgTAP suite cannot:
 *   · the generator reads public.customer_tax_identities. Poisoning the OLD source of truth
 *     (customer_relationships.customer_data) changes nothing on the printed invoice; changing the
 *     column changes it immediately. That is the difference between "the column exists" and "the
 *     column is what is believed".
 *   · a customer with no GSTIN on file makes generateTaxInvoice THROW and store nothing, where
 *     until wave 7 it produced a stored, downloadable document with an empty GSTIN field.
 *   · the finance contact is resolved from public.customer_contacts (dom020), not from a string.
 *   · the seed's JSONB actually reached the columns on this database.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { createDocumentService, RecipientGstinMissingError } from '../src/documentService';
import { createInvoiceService } from '../src/invoiceService';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string, meena: string, deepa: string;
let invoiceId: string, customerId: string, customerCode: string;

function runnerAs(uid: string) {
  return async (sql: string, params: unknown[]) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`,
      [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set role authenticated`);
    await client.query(`savepoint stmt`);
    try { const r = await client.query(sql, params as any[]); await client.query(`release savepoint stmt`); return r; }
    catch (e) { await client.query(`rollback to savepoint stmt`); throw e; }
    finally {
      await client.query(`reset role`);
      await client.query(`select set_config('request.jwt.claims', '{}', false)`);
    }
  };
}
const asMeena = () => createDocumentService(runnerAs(meena));
const invAsMeena = () => createInvoiceService(runnerAs(meena));

d('TRZ-GST · the customer GST identity the invoice actually reads', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');

    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username='meena'`)).rows[0].user_id;
    // Added by TRZ-CUS (wave 8). dom085 narrowed writes to public.customer_tax_identities to
    // `customers.manage`, which `meena` (lsp_billing_specialist) does not hold - she reads the
    // recipient block to generate an invoice and does not maintain it. `deepa` (lsp_management)
    // does, and is the seat that can ATTEMPT the write the CHECK below is meant to refuse.
    deepa = (await client.query(`select user_id from public.field_personas where demo_username='deepa'`)).rows[0].user_id;

    // Any ISSUED invoice whose customer has a GSTIN on file. Chosen by QUERY and not by literal,
    // because the invoice numbers in the seed belong to other lanes' registries and this suite
    // claims none of them.
    const r = await client.query(
      `select i.id, i.billing_customer_id, cr.customer_code
         from public.customer_invoices i
         join public.customer_relationships cr on cr.id = i.billing_customer_id
         join public.customer_tax_identities t on t.customer_id = cr.id and t.account_id = i.account_id
        where i.account_id = $1 and i.status = 'issued' and t.gstin is not null
        order by i.invoice_number limit 1`, [teamId]);
    invoiceId = r.rows[0]?.id;
    customerId = r.rows[0]?.billing_customer_id;
    customerCode = r.rows[0]?.customer_code;
  });
  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  /* ── the seed's JSONB reached the columns ───────────────────────────────── */

  it('every customer whose customer_data carries a GSTIN has it on the columns', async () => {
    const missing = (await client.query(
      `select cr.customer_code, cr.customer_data->>'gstin' as jsonb_gstin
         from public.customer_relationships cr
         left join public.customer_tax_identities t on t.customer_id = cr.id
        where cr.customer_data->>'gstin' is not null
          and (t.id is null or t.gstin is distinct from upper(btrim(cr.customer_data->>'gstin')))`)).rows;
    expect(missing, `stranded in JSONB: ${JSON.stringify(missing)}`).toHaveLength(0);

    const promoted = (await client.query(`select count(*)::int as n from public.customer_tax_identities where gstin is not null`)).rows[0].n;
    expect(promoted, 'the demo tenant has GST identities on the columns, not only in a blob').toBeGreaterThanOrEqual(5);
  });

  it('carries the identity fields a tax invoice is required to print', async () => {
    const t = (await client.query(
      `select gstin, pan, billing_address, state_of_supply, state_code, registration_type
         from public.customer_tax_identities where customer_id = $1`, [customerId])).rows[0];
    expect(t.gstin).toMatch(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/);
    expect(t.pan).toBe(t.gstin.substring(2, 12));
    expect(t.state_code).toBe(t.gstin.substring(0, 2));
    expect(t.billing_address.length).toBeGreaterThan(0);
    expect(t.registration_type).toBe('regular');
  });

  /* ── which row the generator believes ───────────────────────────────────── */

  it('reads the COLUMN: poisoning customer_data changes nothing on the invoice', async () => {
    const before = await invAsMeena().printModel(teamId, invoiceId);
    const onFile = (await client.query(`select gstin from public.customer_tax_identities where customer_id=$1`, [customerId])).rows[0].gstin;
    expect(before.recipient.gstin).toBe(onFile);

    // The value the OLD source of truth would have supplied. It is not even a well-formed GSTIN,
    // which is the point: the JSONB accepted it without complaint.
    await client.query(
      `update public.customer_relationships set customer_data = customer_data || '{"gstin":"POISONED000000","pan":"POISONED00","state":"Wakanda"}'::jsonb
        where id = $1`, [customerId]);
    const after = await invAsMeena().printModel(teamId, invoiceId);
    expect(after.recipient.gstin, 'the JSONB is no longer the source of truth').toBe(onFile);
    expect(after.recipient.pan).toBe(before.recipient.pan);
    expect(after.recipient.state).toBe(before.recipient.state);
  });

  it('follows the COLUMN when the column changes', async () => {
    const t = (await client.query(`select state_of_supply from public.customer_tax_identities where customer_id=$1`, [customerId])).rows[0];
    const code = (await client.query(`select public.gst_state_code($1) as c`, [t.state_of_supply])).rows[0].c;
    const replacement = `${code}AAACT9999T1ZK`;
    await client.query(`update public.customer_tax_identities set gstin=$1, pan='AAACT9999T' where customer_id=$2`, [replacement, customerId]);
    const pm = await invAsMeena().printModel(teamId, invoiceId);
    expect(pm.recipient.gstin).toBe(replacement);
    expect(pm.recipient.pan).toBe('AAACT9999T');
    expect((pm as any).irn_payload.BuyerDtls.Gstin, 'and the e-invoice payload carries it too').toBe(replacement);
  });

  it('resolves the finance contact from customer_contacts, not from a loose string', async () => {
    await client.query(
      `insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default, is_active)
       values ($1, $2, 'finance', 'GST Suite Contact', 'gst.suite@example.test', false, true)`, [teamId, customerId]);
    await client.query(`update public.customer_contacts set is_default = false where customer_id = $1 and kind = 'finance'`, [customerId]);
    await client.query(
      `update public.customer_contacts set is_default = true where id =
         (select id from public.customer_contacts where customer_id=$1 and kind='finance' and email='gst.suite@example.test')`, [customerId]);
    const pm = await invAsMeena().printModel(teamId, invoiceId);
    expect(pm.recipient.finance_contact_email).toBe('gst.suite@example.test');
  });

  /* ── the loud failure ───────────────────────────────────────────────────── */

  it('REFUSES to store a tax invoice for a recipient with no GSTIN, and stores nothing', async () => {
    const storedBefore = (await client.query(
      `select count(*)::int as n from public.lr_documents where kind='tax_invoice' and source_invoice_id=$1`, [invoiceId])).rows[0].n;

    await client.query(
      `update public.customer_tax_identities set gstin = null, pan = null, registration_type = 'unregistered'
        where customer_id = $1`, [customerId]);

    await expect(asMeena().generateTaxInvoice(teamId, invoiceId)).rejects.toBeInstanceOf(RecipientGstinMissingError);
    await expect(asMeena().generateTaxInvoice(teamId, invoiceId)).rejects.toThrow(customerCode);

    const storedAfter = (await client.query(
      `select count(*)::int as n from public.lr_documents where kind='tax_invoice' and source_invoice_id=$1`, [invoiceId])).rows[0].n;
    expect(storedAfter, 'the refusal is a refusal, not a partial write').toBe(storedBefore);
  });

  it('refuses the PREVIEW too: a blank GSTIN is a data task, not a document', async () => {
    await expect(asMeena().previewTaxInvoice(teamId, invoiceId)).rejects.toBeInstanceOf(RecipientGstinMissingError);
  });

  it('and the print model says why, in the warnings, and where the GSTIN is recorded', async () => {
    const pm = await invAsMeena().printModel(teamId, invoiceId);
    expect(pm.recipient.gstin).toBeNull();
    // the finance desk reads this box as printed: the customer record, in words, not the table name
    expect(pm.warnings.join(' | ')).toContain('Customer GSTIN is missing from the customer record: this cannot be issued as a tax invoice');
    expect(pm.warnings.join(' | ')).not.toContain('customer_tax_identities');
  });

  it('renders again the moment a GSTIN is recorded', async () => {
    const t = (await client.query(`select state_of_supply from public.customer_tax_identities where customer_id=$1`, [customerId])).rows[0];
    const code = (await client.query(`select public.gst_state_code($1) as c`, [t.state_of_supply])).rows[0].c;
    await client.query(
      `update public.customer_tax_identities set gstin=$1, pan='AAACT9999T', registration_type='regular' where customer_id=$2`,
      [`${code}AAACT9999T1ZK`, customerId]);
    const docs = await asMeena().generateTaxInvoice(teamId, invoiceId);
    expect(docs.length).toBeGreaterThan(0);
    const html = Buffer.from(
      (await client.query(`select bytes from public.lr_documents where id=$1`, [docs[0]!.id])).rows[0].bytes).toString('utf8');
    expect(html).toContain(`${code}AAACT9999T1ZK`);
  });

  /* ── the constraint is live on the write path an operator uses ──────────── */

  it('refuses a malformed GSTIN through an authenticated session, not only as postgres', async () => {
    // As a seat that MAY write the GST identity, so what refuses is the CHECK and unambiguously not
    // the permission gate. Ran as `meena` until wave 8; dom085 narrowed the write to
    // `customers.manage` and her update stopped raising - it started matching zero rows, silently,
    // which would have made this assertion pass for the wrong reason had it not been a `rejects`.
    await expect(runnerAs(deepa)(
      `update public.customer_tax_identities set gstin = '123456789012345' where customer_id = $1`, [customerId]))
      .rejects.toThrow(/customer_tax_identities_gstin_chk/);
  });

  it('and a seat that may READ the recipient block may not REWRITE it (dom085)', async () => {
    // The other half, recorded here because this is the suite that says what the invoice reads.
    // meena generates tax invoices and must keep reading this table; maintaining a customer's GST
    // identity is a different act with a different permission. An UPDATE refused by a policy raises
    // NOTHING - it matches no rows - so the proof is the value afterwards, not an exception.
    const before = (await client.query(
      `select gstin from public.customer_tax_identities where customer_id=$1`, [customerId])).rows[0].gstin;
    expect(before, 'the control: there IS a GSTIN on file to fail to change').toBeTruthy();
    const r = await runnerAs(meena)(
      `update public.customer_tax_identities set gstin = '33AAACZ0000Z1ZA' where customer_id = $1`, [customerId]);
    expect(r.rowCount, 'meena holds customers.view, not customers.manage').toBe(0);
    expect((await client.query(
      `select gstin from public.customer_tax_identities where customer_id=$1`, [customerId])).rows[0].gstin).toBe(before);
  });

  /* ── the finding this lane is reporting, as a test rather than a claim ──── */

  it('reports when the route rule and the recipient registered state disagree', async () => {
    // docs/01 §13.1 decides CGST/SGST vs IGST from origin vs destination state, and sets the place
    // of supply to the DESTINATION. IGST Act s.12(8)(a) makes the place of supply for transport to a
    // registered person the RECIPIENT'S OWN state. On this fixture the two disagree, and the invoice
    // follows the client's stated requirement while saying so. Changing a tax basis is a founder
    // decision; this test exists so the disagreement can never be silent.
    const inv = (await client.query(`select place_of_supply from public.customer_invoices where id=$1`, [invoiceId])).rows[0];
    const t = (await client.query(`select state_of_supply from public.customer_tax_identities where customer_id=$1`, [customerId])).rows[0];
    const pm = await invAsMeena().printModel(teamId, invoiceId);
    const w = pm.warnings.join(' | ');
    if (inv.place_of_supply !== t.state_of_supply) {
      expect(w).toContain('IGST Act s.12(8)(a)');
      expect(w).toContain(t.state_of_supply);
    } else {
      expect(w).not.toContain('IGST Act s.12(8)(a)');
    }
  });
});
