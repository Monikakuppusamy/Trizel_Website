/**
 * TRZ-DOC · the three generators against the real schema, as real authenticated sessions.
 *
 * RLS and has_permission in force, never service-role, on the seeded demo tenant (TRIZEL_TEST_DB);
 * skips loudly without one. Everything runs inside one transaction that is rolled back, so the
 * database is unchanged afterwards and no other suite's fixtures move.
 *
 * What this proves that packages/domain/tests/documentRender.test.ts cannot:
 *   · the right model reaches the template (the bytes in the table contain the LR's real fields)
 *   · regenerating REPLACES a document rather than adding a second one nobody points at
 *   · an uploaded scan outranks the generated record for the same kind
 *   · a draft invoice is never stored, an issued one is, and a consolidated one lands on every LR
 *   · the customer's own door opens on their document and refuses the customer next door's
 *   · the portal projection flips from an accurate apology to an available document and back
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createDocumentService, chargeVisibility, documentOperationId, isGeneratedDocumentId, uuidv5,
  DocumentCollisionError, InvoiceNotIssuedError, LrNotVisibleError, NoMasterShipmentError,
} from '../src/documentService';
import { createInvoiceService, PermissionDeniedError } from '../src/invoiceService';
import { createCreditNoteService } from '../src/creditNoteService';
import { DOCUMENT_RENDER_VERSION } from '../src/documentRender';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string, otherId: string, c3: string;
let priya: string, meena: string, ravi: string, suresh: string, otherOwner: string, coastalUser: string, kaveriUser: string;
const lr: Record<string, string> = {};
/** The individual invoice raised on 000954, shared by the invoice block and the portal block. */
let invoice954 = '', invoice954Number = '';

/** One statement as an authenticated user, savepointed so an expected error stays observable. */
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
      // Claims are session-wide (set_config is_local=false), so a statement run as a CUSTOMER would
      // otherwise leave the whole connection speaking as that customer: the next
      // refresh_portal_projection then fails with "not yours to refresh" and the failure looks like
      // a defect in the projector. Hand the connection back with no identity.
      await client.query(`select set_config('request.jwt.claims', '{}', false)`);
    }
  };
}
const asPriya = () => createDocumentService(runnerAs(priya));
const asMeena = () => createDocumentService(runnerAs(meena));
const bytesOf = (row: any) => Buffer.from(row.bytes).toString('utf8');

/** Run `fn`, then take back everything it did, inside the suite's own transaction. */
async function undoing<T>(fn: () => Promise<T>): Promise<T> {
  await client.query('savepoint undoing');
  try { return await fn(); }
  finally { await client.query('rollback to savepoint undoing'); await client.query('release savepoint undoing'); }
}

/** What a seat files ahead of a generated document: the bytes are a marker, so a change to them is visible. */
const FILED_AHEAD = 'FILED-AHEAD-OF-THE-DOCUMENT-BY-A-SEAT';

/**
 * One INSERT into lr_documents as an authenticated seat, RLS and the write gates in force, at an operation id
 * the seat chose. The seat's own role decides whether it is admitted, and a refusal is the caller's to see.
 */
async function fileAhead(seat: string, kind: string, houseRecordId: string, operationId: string) {
  const r = await runnerAs(seat)(
    `insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
     values ($1, $2, $3, $4, 'text/html', $5, $6, 'uploaded') returning id, kind, operation_id`,
    [teamId, houseRecordId, kind, operationId, FILED_AHEAD.length, Buffer.from(FILED_AHEAD)]);
  return r.rows[0] as { id: string; kind: string; operation_id: string };
}

/** The constraint dom173 puts on public.lr_documents: a version-5 operation id is the generated document's own. */
const RESERVED_ID_CHECK = 'lr_documents_generated_id_reserved';
/** The migration itself, read when a case runs it (so that a tree without the file fails those cases and not the whole suite). */
const dom173Sql = () => readFileSync(fileURLToPath(
  new URL('../../../../apps/web/supabase/migrations/20260823200113_dom173_reserve_generated_document_ids.sql', import.meta.url)), 'utf8');

/**
 * A row at a generated document's operation id as it can exist on a database that has not taken dom173 yet: filed by the seat,
 * through the same INSERT as fileAhead, with the constraint taken off. dom173 refuses to create such a row and the migration file
 * refuses to be applied over one, so a database that has taken the migration cannot hold one; this is the database in the window
 * between deploying the code and taking the migration, which is where the store() guard of PR 230 has to hold on its own. The DDL
 * is transactional, so the `undoing` that wraps each case puts the constraint back exactly as it was. Where the constraint does not
 * exist (a tree before dom173) this is fileAhead.
 */
async function plantLegacyRow(seat: string, kind: string, houseRecordId: string, operationId: string) {
  await client.query(`alter table public.lr_documents drop constraint if exists ${RESERVED_ID_CHECK}`);
  return fileAhead(seat, kind, houseRecordId, operationId);
}

/**
 * Rebuild the customer's slice exactly as a page load does — AS THE CUSTOMER, because
 * packages/demo-api/routes/portal.ts refreshes the caller's own slice on every portal read and
 * public.refresh_portal_projection checks the caller against the relationship (035). Then read the
 * result as the test's own superuser session, which is inspection and not a security claim.
 */
async function portalDocs(lrNumber: string) {
  await runnerAs(coastalUser)(`select public.refresh_portal_projection($1)`, [c3]);
  return (await client.query(
    `select pd.kind, pd.available, pd.byte_size, pd.content_type, pd.unavailable_reason, pd.source_document_id, pd.id
       from public.portal_documents pd
       join public.portal_shipments ps on ps.id = pd.portal_shipment_id
       join public.house_records hr on hr.id = ps.source_house_record_id
      where hr.lr_number = $1 order by pd.kind`, [lrNumber])).rows;
}

d('TRZ-DOC · generating the lorry receipt, the air waybill copy and the tax invoice', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');

    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    otherId = (await client.query(`select id from public.accounts where slug='other-lsp-demo'`)).rows[0].id;
    c3 = (await client.query(`select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C3'`, [teamId])).rows[0].id;
    const persona = async (u: string) =>
      (await client.query(`select user_id from public.field_personas where demo_username=$1`, [u])).rows[0].user_id;
    priya = await persona('priya');
    meena = await persona('meena');
    ravi = await persona('ravi');
    suresh = await persona('suresh');
    coastalUser = await persona('coastal');
    kaveriUser = await persona('kaveri');
    otherOwner = (await client.query(`select id from auth.users where email='other.owner@svaan.local'`)).rows[0].id;

    for (const n of ['000950', '000951', '000952', '000953', '000954', '000955']) {
      lr[n] = (await client.query(`select id from public.house_records where account_id=$1 and lr_number=$2`, [teamId, `BLIS/MAA/26/${n}`])).rows[0].id;
    }

    /* START FROM "NOTHING HAS BEEN GENERATED AND NOTHING HAS BEEN INVOICED", inside the transaction.
       packages/domain/tests/docRoutes.integration.test.ts deliberately COMMITS documents and an
       issued invoice — that is how the portal page is proven to stop apologising for real. Without
       this reset, whether THIS suite is green would depend on which of the two ran first on the
       database, which is exactly the one-identifier-two-owners trap that cost wave 1 and wave 2
       five merge runs. Everything below is rolled back in afterAll. */
    await client.query(`update public.house_records set status='pod_received'
                         where account_id=$1 and status='invoiced'
                           and id in (select house_record_id from public.invoice_lr_links)`, [teamId]);
    // Credit notes (017) reference invoice LINES, so they come out first — the FK is doing its job
    // and refusing to let an issued credit note lose the line it credits. Found on the merged tree,
    // which is the only place it could be found: this suite is green alone on any database that has
    // no credit note in it, and the seed grew one in wave 5.
    // FK order, innermost first: the drawdown ledger points at credit_notes (a `reverse` row names
    // the credit note it came from), credit_note_lines point at customer_invoice_lines, and the
    // receipts and the tracker point at the invoice. Getting the order wrong does not corrupt
    // anything — the constraints refuse, one at a time, which is what they are for.
    await client.query(`delete from public.spend_drawdown_ledger where account_id=$1`, [teamId]);
    // Issued credit notes and their lines are sealed (dom134) exactly as issued invoices are (dom121), and this reset wants them
    // gone for the same reason and in the same way: session_replication_role = replica, local to this transaction, which is
    // rolled back in afterAll. It skips foreign-key actions too, so the order below (children first) is what keeps it honest.
    await client.query(`set local session_replication_role = replica`);
    await client.query(`delete from public.credit_note_lines where account_id=$1`, [teamId]);
    await client.query(`delete from public.credit_notes where account_id=$1`, [teamId]);
    await client.query(`set local session_replication_role = origin`);
    await client.query(`delete from public.invoice_receipts where account_id=$1`, [teamId]);
    await client.query(`delete from public.provision_entries where account_id=$1`, [teamId]);
    await client.query(`delete from public.invoice_lr_links where account_id=$1`, [teamId]);
    // The seeded invoices are ISSUED, and an issued invoice is sealed (TRZ-179, dom121): its lines and its
    // row cannot be deleted. This reset does want them gone, inside a transaction that is rolled back in
    // afterAll, so it steps around the seal the one way that is local to this transaction and takes no
    // table lock: session_replication_role = replica skips ordinary (origin) triggers, and `set local`
    // ends it with the transaction. Every child of these rows was deleted above, in FK order, because
    // replica mode skips the foreign-key actions as well; it is switched back before anything else runs.
    await client.query(`set local session_replication_role = replica`);
    await client.query(`delete from public.customer_invoice_lines where account_id=$1`, [teamId]);
    await client.query(`delete from public.customer_invoices where account_id=$1`, [teamId]);
    await client.query(`set local session_replication_role = origin`);
    await client.query(`delete from public.lr_documents where origin='generated'`);
  });
  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  /* ── identity ───────────────────────────────────────────────────────────── */

  describe('a document\'s identity is a function of what it is a document of', () => {
    it('derives an RFC 4122 v5 uuid, stable across processes', () => {
      // The published test vector for uuidv5 in the DNS namespace.
      expect(uuidv5('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'www.example.com'))
        .toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2');
    });

    it('gives one operation id per (kind, LR), and never the same id for two kinds', () => {
      const a = documentOperationId('lr', lr['000954']!);
      expect(documentOperationId('lr', lr['000954']!)).toBe(a);
      expect(documentOperationId('mawb', lr['000954']!)).not.toBe(a);
      expect(documentOperationId('lr', lr['000953']!)).not.toBe(a);
    });
  });

  /* ── the lorry receipt ──────────────────────────────────────────────────── */

  describe('the lorry receipt', () => {
    it('stores a generated document carrying the LR\'s own fields', async () => {
      const doc = await asPriya().generateLorryReceipt(teamId, lr['000954']!);
      expect(doc.kind).toBe('lr');
      expect(doc.document_number).toBe('BLIS/MAA/26/000954');
      expect(doc.content_type).toBe('text/html; charset=utf-8');
      expect(doc.render_version).toBe(DOCUMENT_RENDER_VERSION);
      expect(doc.regenerated).toBe(false);
      expect(doc.byte_size).toBeGreaterThan(4_000);

      const row = (await client.query(`select * from public.lr_documents where id=$1`, [doc.id])).rows[0];
      expect(row.origin).toBe('generated');
      expect(row.generated_at).not.toBeNull();
      expect(row.operation_id).toBe(documentOperationId('lr', lr['000954']!));
      expect(row.byte_size).toBe(Buffer.from(row.bytes).length);

      const html = bytesOf(row);
      for (const v of ['BLIS/MAA/26/000954', 'Coastal Polymers Pvt Ltd', 'Konkan Packaging',
        '441122338899', 'CP/INV/26-27/0921', '098-44556677', '6E-332', 'Polymer granules',
        'S Bhosale', '@page { size: A4 portrait;']) {
        expect(html, v).toContain(v);
      }
      // the chargeable weight the freight is billed on
      expect(html).toContain('75 kg');
    });

    it('regenerating replaces the same row and orphans nothing', async () => {
      const first = await asPriya().generateLorryReceipt(teamId, lr['000953']!);
      const again = await asPriya().generateLorryReceipt(teamId, lr['000953']!);
      expect(again.id).toBe(first.id);
      expect(again.operation_id).toBe(first.operation_id);
      expect(again.regenerated).toBe(true);
      const n = (await client.query(
        `select count(*)::int as n from public.lr_documents where house_record_id=$1 and kind='lr'`, [lr['000953']])).rows[0].n;
      expect(n).toBe(1);
    });

    it('picks up a correction: change the LR, regenerate, the bytes say the new thing', async () => {
      await client.query(`update public.house_records set chargeable_weight = 412.5 where id=$1`, [lr['000952']]);
      const doc = await asPriya().generateLorryReceipt(teamId, lr['000952']!);
      const html = bytesOf((await client.query(`select bytes from public.lr_documents where id=$1`, [doc.id])).rows[0]);
      expect(html).toContain('412.5 kg');
      await client.query(`update public.house_records set chargeable_weight = 341.2 where id=$1`, [lr['000952']]);
      const doc2 = await asPriya().generateLorryReceipt(teamId, lr['000952']!);
      expect(doc2.id).toBe(doc.id);
      expect(bytesOf((await client.query(`select bytes from public.lr_documents where id=$1`, [doc.id])).rows[0])).toContain('341.2 kg');
    });

    it('an SFR number typed on the LR reaches the printed lorry receipt (REQ-PLT-06)', async () => {
      await client.query(`update public.house_records set sfr_number = 'SFR/ZF/2026/9911' where id=$1`, [lr['000955']]);
      const doc = await asPriya().generateLorryReceipt(teamId, lr['000955']!);
      const html = bytesOf((await client.query(`select bytes from public.lr_documents where id=$1`, [doc.id])).rows[0]);
      expect(html).toContain('SFR/ZF/2026/9911');

      // and an LR nobody typed one on prints the field blank ('—'), never the word "null"
      await client.query(`update public.house_records set sfr_number = null where id=$1`, [lr['000955']]);
      const doc2 = await asPriya().generateLorryReceipt(teamId, lr['000955']!);
      const html2 = bytesOf((await client.query(`select bytes from public.lr_documents where id=$1`, [doc2.id])).rows[0]);
      expect(html2).not.toContain('SFR/ZF/2026/9911');
      expect(html2).not.toContain('null');
    });

    it('a driver can render a receipt for an LR he can see', async () => {
      const doc = await createDocumentService(runnerAs(ravi)).generateLorryReceipt(teamId, lr['000951']!);
      expect(doc.document_number).toBe('BLIS/MAA/26/000951');
    });

    it('another carrier cannot render this carrier\'s LR at all', async () => {
      await expect(createDocumentService(runnerAs(otherOwner)).generateLorryReceipt(otherId, lr['000954']!))
        .rejects.toBeInstanceOf(LrNotVisibleError);
      await expect(createDocumentService(runnerAs(otherOwner)).generateLorryReceipt(teamId, lr['000954']!))
        .rejects.toBeInstanceOf(LrNotVisibleError);
    });

    it('withholds the charges unless the payment term entitles the reader to them', async () => {
      expect(chargeVisibility('prepaid', 4).visible).toBe(false);
      expect(chargeVisibility('to_be_billed', 4).visible).toBe(false);
      expect(chargeVisibility('to_pay', 4).visible).toBe(true);
      expect(chargeVisibility('to_pay', 0).visible).toBe(false);

      // 000954 is prepaid: its priced lines exist, and none of them is on the page
      const priced = (await client.query(
        `select amount_paise from public.lr_charge_lines where house_record_id=$1 order by line_no`, [lr['000954']])).rows;
      expect(priced.length).toBeGreaterThan(0);
      const html = bytesOf((await client.query(
        `select bytes from public.lr_documents where house_record_id=$1 and kind='lr'`, [lr['000954']])).rows[0]);
      expect(html).toContain('settled by the account holder');
      expect(html).not.toContain('Total charges (before GST)');

      await client.query(`update public.house_records set payment_mode='to_pay' where id=$1`, [lr['000954']]);
      const topay = await asPriya().generateLorryReceipt(teamId, lr['000954']!);
      const topayHtml = bytesOf((await client.query(`select bytes from public.lr_documents where id=$1`, [topay.id])).rows[0]);
      expect(topayHtml).toContain('Total charges (before GST)');
      expect(topayHtml).toContain('996531');
      await client.query(`update public.house_records set payment_mode='prepaid' where id=$1`, [lr['000954']]);
      await asPriya().generateLorryReceipt(teamId, lr['000954']!);
    });

    it('never writes a buy-side cost or a vendor name into the bytes', async () => {
      const vendors = (await client.query(
        `select distinct vendor_name from public.lr_cost_lines where account_id=$1 and vendor_name is not null`, [teamId])).rows;
      expect(vendors.length).toBeGreaterThan(0);        // there ARE vendors to leak
      const html = bytesOf((await client.query(
        `select bytes from public.lr_documents where house_record_id=$1 and kind='lr'`, [lr['000954']])).rows[0]);
      for (const v of vendors) expect(html, v.vendor_name).not.toContain(v.vendor_name);
    });
  });

  /* ── the air waybill copy ───────────────────────────────────────────────── */

  describe('the air waybill copy', () => {
    it('renders Trizel\'s record, and says in the document that it is not the airline\'s original', async () => {
      const doc = await asPriya().generateAirWaybillCopy(teamId, lr['000954']!);
      expect(doc.kind).toBe('mawb');
      expect(doc.document_number).toBe('098-44556677');
      const html = bytesOf((await client.query(`select bytes from public.lr_documents where id=$1`, [doc.id])).rows[0]);
      expect(html).toContain('not a scan of the');
      expect(html).toContain('098-44556677');
      expect(html).toContain('6E-332');
    });

    it('refuses an LR that is not on a flight yet, in a sentence', async () => {
      await expect(asPriya().generateAirWaybillCopy(teamId, lr['000950']!))
        .rejects.toBeInstanceOf(NoMasterShipmentError);
    });

    it('shows the customer their own house record only, never the master\'s other shipments', async () => {
      const others = (await client.query(
        `select hr.lr_number from public.house_records hr
          where hr.master_shipment_id = (select master_shipment_id from public.house_records where id=$1)
            and hr.id <> $1`, [lr['000954']])).rows;
      expect(others.length).toBeGreaterThan(0);        // there ARE other shipments on this MAWB
      const html = bytesOf((await client.query(
        `select bytes from public.lr_documents where house_record_id=$1 and kind='mawb'`, [lr['000954']])).rows[0]);
      for (const o of others) expect(html, o.lr_number).not.toContain(o.lr_number);
    });

    it('is outranked by a real scan the moment one is uploaded', async () => {
      const scan = Buffer.from('%PDF-1.4 pretend airline original');
      const uploaded = (await client.query(
        `insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
         values ($1,$2,'mawb',gen_random_uuid(),'application/pdf',$3,$4,'uploaded') returning id`,
        [teamId, lr['000954'], scan.length, scan])).rows[0].id;

      const docs = await portalDocs('BLIS/MAA/26/000954');
      const mawb = docs.find((x: any) => x.kind === 'mawb');
      expect(mawb.available).toBe(true);
      expect(mawb.source_document_id).toBe(uploaded);
      expect(mawb.content_type).toBe('application/pdf');

      await client.query(`delete from public.lr_documents where id=$1`, [uploaded]);
      const back = (await portalDocs('BLIS/MAA/26/000954')).find((x: any) => x.kind === 'mawb');
      expect(back.content_type).toBe('text/html; charset=utf-8');
    });
  });

  /* ── the tax invoice ────────────────────────────────────────────────────── */

  describe('the tax invoice', () => {

    it('refuses to store a draft, but will render one for finance to read', async () => {
      const inv = createInvoiceService(runnerAs(meena));
      const draft = await inv.generateIndividual({ accountId: teamId, lrId: lr['000954']! });
      invoice954 = draft.id;
      expect(draft.status).toBe('draft');
      expect(draft.gst_type).toBe('igst');            // Tamil Nadu -> Maharashtra

      const preview = await asMeena().previewTaxInvoice(teamId, invoice954);
      expect(preview.status).toBe('draft');
      expect(preview.invoice_number).toBeNull();
      expect(preview.html).toContain('DRAFT');
      expect(preview.html).toContain('no legal effect');

      await expect(asMeena().generateTaxInvoice(teamId, invoice954)).rejects.toBeInstanceOf(InvoiceNotIssuedError);
      const stored = (await client.query(
        `select count(*)::int as n from public.lr_documents where kind='tax_invoice' and house_record_id=$1`, [lr['000954']])).rows[0].n;
      expect(stored).toBe(0);
    });

    it('stores an issued one, with every mandatory field on the page', async () => {
      const inv = createInvoiceService(runnerAs(meena));
      await inv.issue({ accountId: teamId, invoiceId: invoice954 });
      invoice954Number = (await client.query(`select invoice_number from public.customer_invoices where id=$1`, [invoice954])).rows[0].invoice_number;

      const docs = await asMeena().generateTaxInvoice(teamId, invoice954);
      expect(docs).toHaveLength(1);
      expect(docs[0]!.document_number).toBe(invoice954Number);

      const row = (await client.query(`select * from public.lr_documents where id=$1`, [docs[0]!.id])).rows[0];
      expect(row.source_invoice_id).toBe(invoice954);
      expect(row.kind).toBe('tax_invoice');
      const html = bytesOf(row);
      for (const v of ['TAX INVOICE', invoice954Number, '33AAACB0000B1Z9', '33AAACC3333C1ZP',
        'Place of supply', 'Maharashtra', '996531', 'Amount in words', 'PO-CP-2026-021',
        'IRN-ready, not filed', 'no GST Suvidha Provider is connected yet', 'BLIS/MAA/26/000954']) {
        expect(html, v).toContain(v);
      }
      // the stored page goes to the customer: its IRN note and footer carry no assumption id,
      // config key, migration number or internal doc reference
      for (const code of [/ASM-\d/, /gst\.gsp/, /invoice\.trigger/, /po\.consumption_trigger/, /supplier\.identifiers_verified/, /migration \d/i, /docs\/\d/]) {
        expect(html, String(code)).not.toMatch(code);
      }
      // an IGST invoice carries IGST columns and neither CGST nor SGST
      expect(html).toContain('IGST ₹');
      expect(html).not.toContain('CGST ₹');

      // the totals on the page are the invoice's own, to the paise
      const money = (await client.query(
        `select taxable_paise, igst_paise, grand_total_paise, total_in_words from public.customer_invoices where id=$1`, [invoice954])).rows[0];
      const rupees = (p: string | number) => (Number(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
      expect(html).toContain(rupees(money.grand_total_paise));
      expect(html).toContain(rupees(money.igst_paise));
      expect(html).toContain(money.total_in_words);
    });

    it('needs a finance permission, not merely sight of the shipment', async () => {
      await expect(asPriya().generateTaxInvoice(teamId, invoice954)).rejects.toBeInstanceOf(PermissionDeniedError);
      await expect(createDocumentService(runnerAs(ravi)).previewTaxInvoice(teamId, invoice954)).rejects.toBeInstanceOf(PermissionDeniedError);
    });

    it('lands one copy on every LR a consolidated invoice covers', async () => {
      const inv = createInvoiceService(runnerAs(meena));
      // 000940-000942 are the fin fixtures: same customer, same route, all pod_received
      const c1 = (await client.query(`select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C1'`, [teamId])).rows[0].id;
      const today = (await client.query(`select to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD') as d`)).rows[0].d;
      const cons = await inv.generateConsolidated({
        accountId: teamId, customerId: c1, periodStart: '2000-01-01', periodEnd: today,
        originState: 'Tamil Nadu', destinationState: 'Karnataka',   // 000941 + 000942
      });
      await inv.issue({ accountId: teamId, invoiceId: cons.id });
      const docs = await asMeena().generateTaxInvoice(teamId, cons.id);
      expect(docs.length).toBe(cons.lrs.length);
      expect(docs.length).toBeGreaterThan(1);
      expect(new Set(docs.map((x) => x.house_record_id)).size).toBe(docs.length);
      // every copy names every shipment on the invoice, because it is one invoice
      const html = bytesOf((await client.query(`select bytes from public.lr_documents where id=$1`, [docs[0]!.id])).rows[0]);
      for (const l of cons.lrs as any[]) expect(html, l.lr_number).toContain(l.lr_number);
      expect(html).toContain('Consolidated');
      expect(html).toContain('2 house records');
    });

    it('renders the intra-state split as CGST + SGST on a real invoice, not only in a fixture', async () => {
      const inv = createInvoiceService(runnerAs(meena));
      const c1 = (await client.query(`select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C1'`, [teamId])).rows[0].id;
      expect(c1).toBeTruthy();
      const today = (await client.query(`select to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD') as d`)).rows[0].d;
      // 000940 runs Tamil Nadu -> Tamil Nadu: the other half of docs/01 §13.1. DEMO-C1 is set to
      // consolidated invoicing (customer_tax_identities.invoice_format, AT-FIN-032), so this customer
      // is billed through generateConsolidated even for what is, here, a single eligible LR.
      const intra = await inv.generateConsolidated({
        accountId: teamId, customerId: c1, periodStart: '2000-01-01', periodEnd: today,
        originState: 'Tamil Nadu', destinationState: 'Tamil Nadu',
      });
      expect(intra.gst_type).toBe('cgst_sgst');
      await inv.issue({ accountId: teamId, invoiceId: intra.id });
      const docs = await asMeena().generateTaxInvoice(teamId, intra.id);
      const html = bytesOf((await client.query(`select bytes from public.lr_documents where id=$1`, [docs[0]!.id])).rows[0]);
      expect(html).toContain('CGST ₹');
      expect(html).toContain('SGST ₹');
      expect(html).not.toContain('IGST ₹');
      expect(html).toContain('Intra-state supply · CGST + SGST');
    });
  });

  /* ── a document is stored over itself and over nothing else ─────────────── */

  describe('a row filed at a document\'s operation id before the document is stored', () => {
    /* The operation id of a generated document is a function of what it is a document OF
       (documentOperationId), so anyone who can see the lorry receipt can compute it, and anyone who could
       file a document could file one there first. Two things follow, and each has its own cases below.
       store() used to upsert on that id and replace whatever it found WITHOUT touching the row's kind, so the
       bytes of the invoice ended up in a row of the kind the filer chose, which the filer's own role can read,
       while a real tax_invoice row is invisible to a driver (dom102 keys money visibility on the stored kind).
       The independent review of dom130 measured it on 18 Oct 2026 with pod_photo, other and lr; the cases add
       mawb and signature, which complete the kinds a seat can file without a finance permission. store() now
       refuses to write into a row that is not the document (the cases headed "planted"), and since dom173 the
       database does not admit such a row at all (the cases headed "refused by the database"): a version-5
       operation id belongs to the generated document it names. The "planted" cases need a row that the
       database no longer lets anyone create, so plantLegacyRow makes the one a database that has not taken
       dom173 yet can hold. Each case undoes itself with a savepoint, and the suite rolls the whole transaction
       back, so the block leaves the database as it found it. */
    const filer: Record<string, () => string> = { suresh: () => suresh, ravi: () => ravi };
    /** Every row, whoever may read it, whose bytes contain `needle` (a bytea search: the table also holds photographs). */
    const holders = async (needle: string) => (await client.query(
      `select id, kind, origin, house_record_id from public.lr_documents
        where position(convert_to($1::text, 'UTF8') in bytes) > 0 order by kind, id`, [needle])).rows as any[];
    /** The same question as a seat on this tenant, RLS in force: what can it actually read? */
    const readableBy = async (uid: string, houseRecordId: string, needle: string) => (await runnerAs(uid)(
      `select id, kind from public.lr_documents
        where house_record_id = $1 and position(convert_to($2::text, 'UTF8') in bytes) > 0 order by kind, id`,
      [houseRecordId, needle])).rows as any[];
    /** The row as it stands, its body cut short so that a failure reads as a sentence and not as a rendered page. */
    const stored = async (id: string) => {
      const row = (await client.query(
        `select kind, origin, house_record_id, convert_from(bytes, 'UTF8') as body from public.lr_documents where id=$1`, [id])).rows[0];
      return { ...row, body: row.body.length > 70 ? `${row.body.slice(0, 70)}... (${row.body.length} chars)` : row.body };
    };
    /** 'pod_photo 6f1c...' : a row named by its kind and id, so an assertion on a list of them says what is in it. */
    const named = (rows: Array<{ kind: string; id: string }>) => rows.map((r) => `${r.kind} ${r.id}`);
    /** The state the hole needs: the invoice is issued and its copy is not stored yet. */
    const withNoStoredInvoiceCopy = () =>
      client.query(`delete from public.lr_documents where house_record_id=$1 and kind='tax_invoice'`, [lr['000954']]);
    const settle = <T>(p: Promise<T>) => p.then((value) => ({ value, error: undefined as unknown }), (error: unknown) => ({ value: undefined, error }));

    const FILINGS: ReadonlyArray<readonly [string, string]> = [
      ['suresh', 'pod_photo'],   // holds shipments.deliver, so the dom130 gate admits it
      ['suresh', 'other'],
      ['ravi', 'other'],         // a driver: holds neither permission dom130 asks for, and is admitted for every kind it does not name
      ['ravi', 'lr'],
      ['ravi', 'mawb'],
      ['ravi', 'signature'],
    ];
    const REFUSED = { code: '23514', constraint: RESERVED_ID_CHECK };

    for (const [who, kind] of FILINGS) {
      it(`refused by the database: a ${kind} filed by ${who} at the invoice's operation id, after which the invoice is stored into a row of its own`, async () => {
        expect(invoice954, 'needs the invoice the tax invoice block above issued').not.toBe('');
        await undoing(async () => {
          await withNoStoredInvoiceCopy();
          const opId = documentOperationId('tax_invoice', lr['000954']!);
          const refused = await settle(fileAhead(filer[who]!(), kind, lr['000954']!, opId));
          expect(refused.error, 'the seat\'s own INSERT is refused: a version-5 id is the generated document\'s').toMatchObject(REFUSED);

          const docs = await asMeena().generateTaxInvoice(teamId, invoice954);
          expect(docs).toHaveLength(1);
          expect(docs[0]).toMatchObject({ kind: 'tax_invoice', operation_id: opId, regenerated: false });
          expect(named(await holders(invoice954Number)), 'the invoice is in the tax_invoice row and nowhere else').toEqual([`tax_invoice ${docs[0]!.id}`]);
          expect(named(await readableBy(ravi, lr['000954']!, invoice954Number)), 'a driver cannot read the invoice').toEqual([]);
        });
      });
    }

    it('refused by the database: the slot of every kind of generated document, including a credit note whose number does not exist yet', async () => {
      await undoing(async () => {
        const slots: Array<[string, string]> = [
          ['lr', documentOperationId('lr', lr['000954']!)],
          ['mawb', documentOperationId('mawb', lr['000954']!)],
          ['tax_invoice', documentOperationId('tax_invoice', lr['000954']!)],
          ['credit_note', documentOperationId('credit_note', lr['000954']!, 'BLIS/CN/26-27/99999')],
        ];
        for (const [what, opId] of slots) {
          expect((await settle(fileAhead(ravi, 'other', lr['000954']!, opId))).error, `${what}: ${opId}`).toMatchObject(REFUSED);
        }
      });
    });

    it('refused by the database: a delivery seat\'s photo at a lorry receipt\'s operation id, which is what POST /photos/chunk used to file', async () => {
      await undoing(async () => {
        const refused = await settle(fileAhead(suresh, 'pod_photo', lr['000954']!, documentOperationId('lr', lr['000954']!)));
        expect(refused.error, 'dom130 admits this seat for a pod_photo; the id is what it is refused for').toMatchObject(REFUSED);
      });
    });

    it('refused by the database: the same id spelled in upper case, in braces or without hyphens, which Postgres reads as the same uuid', async () => {
      await undoing(async () => {
        const id = documentOperationId('tax_invoice', lr['000955']!);
        for (const spelling of [id.toUpperCase(), `{${id}}`, id.replace(/-/g, ''), `{${id.toUpperCase().replace(/-/g, '')}}`]) {
          expect((await settle(fileAhead(ravi, 'other', lr['000955']!, spelling))).error, spelling).toMatchObject(REFUSED);
        }
      });
    });

    it('refused by the database: re-keying a row of the seat\'s own onto a document\'s id by UPDATE', async () => {
      await undoing(async () => {
        const mine = await fileAhead(ravi, 'other', lr['000955']!, crypto.randomUUID());
        const moved = await settle(runnerAs(ravi)(
          `update public.lr_documents set operation_id = $2 where id = $1`, [mine.id, documentOperationId('tax_invoice', lr['000955']!)]));
        expect(moved.error).toMatchObject(REFUSED);
        expect((await client.query(`select count(*)::int as n from public.lr_documents where id=$1 and operation_id=$2`, [mine.id, mine.operation_id])).rows[0].n)
          .toBe(1);
      });
    });

    it('not refused: the ids a client chooses, which are version 4, in the shape the handset makes', async () => {
      await undoing(async () => {
        for (const [who, kind] of FILINGS) {
          const row = await fileAhead(filer[who]!(), kind, lr['000955']!, crypto.randomUUID());
          expect(row.kind, `${kind} by ${who}`).toBe(kind);
          expect(isGeneratedDocumentId(row.operation_id), row.operation_id).toBe(false);
        }
      });
    });

    it('isGeneratedDocumentId names exactly the ids the database refuses, in every spelling Postgres reads', async () => {
      const v5 = documentOperationId('credit_note', lr['000954']!, 'BLIS/CN/26-27/00001');
      const v4 = crypto.randomUUID();
      const spellings = (id: string) => {
        const bare = id.replace(/-/g, '');
        return [id, id.toUpperCase(), `{${id}}`, bare, `{${bare}}`, bare.toUpperCase(), bare.match(/.{4}/g)!.join('-')];
      };
      for (const id of [v5, v4]) {
        for (const spelling of spellings(id)) {
          const pg = (await client.query(`select substr($1::uuid::text, 15, 1) = '5' as v5`, [spelling])).rows[0].v5 as boolean;
          expect(isGeneratedDocumentId(spelling), `${spelling} (Postgres says version 5: ${pg})`).toBe(pg);
        }
      }
      expect(isGeneratedDocumentId(v5)).toBe(true);
      expect(isGeneratedDocumentId(v4)).toBe(false);
    });

    it('the migration file refuses a database that still holds a row which breaks the rule: it stops, and names the remedy', async () => {
      await undoing(async () => {
        // a database that has not taken dom173 yet: the constraint is off, and a row was filed ahead of the invoice
        await withNoStoredInvoiceCopy();
        await client.query(`alter table public.lr_documents drop constraint if exists ${RESERVED_ID_CHECK}`);
        const filed = await fileAhead(ravi, 'other', lr['000954']!, documentOperationId('tax_invoice', lr['000954']!));

        // (What the file leaves behind when it stops is shown in docRoutes.integration.test.ts with real psql: here the whole suite is one
        // transaction, so the state after a failure would be the rollback's and not the file's.)
        await client.query('savepoint run_dom173');
        const refused = await settle(client.query(dom173Sql()));
        await client.query('rollback to savepoint run_dom173');
        expect(refused.error, 'the file stops').toMatchObject({ code: '23514' });
        expect((refused.error as Error).message).toContain('dom173');
        expect((refused.error as Error).message, 'and names the remedy').toContain('extensions.uuid_generate_v4()');
        expect((refused.error as { hint?: string }).hint).toContain('ADR-014');

        // the remedy the message names, and the file then applies
        await client.query(`update public.lr_documents set operation_id = extensions.uuid_generate_v4() where id = $1`, [filed.id]);
        await client.query(dom173Sql());
        expect((await client.query(`select convalidated from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = $1`,
          [RESERVED_ID_CHECK])).rows[0].convalidated).toBe(true);
        expect(await stored(filed.id), 'the row survives as evidence').toMatchObject({ kind: 'other', origin: 'uploaded' });
      });
    });

    it('the migration file can be run again over the constraint it left, and leaves it validated', async () => {
      await undoing(async () => {
        await client.query(dom173Sql());
        await client.query(dom173Sql());
        expect((await client.query(
          `select count(*)::int as n, bool_and(convalidated) as ok from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = $1`,
          [RESERVED_ID_CHECK])).rows[0]).toEqual({ n: 1, ok: true });
      });
    });

    const spellingsOf = (id: string) => {
      const bare = id.replace(/-/g, '');
      return [id, id.toUpperCase(), `{${id}}`, bare, bare.toUpperCase(), `{${bare}}`, bare.match(/.{4}/g)!.join('-')];
    };

    it('documentOperationId names the house record by the text Postgres prints, whatever spelling the caller holds, so it agrees with the constraint', async () => {
      for (const spelling of spellingsOf(lr['000954']!)) {
        for (const [kind, extra] of [['lr', undefined], ['mawb', undefined], ['tax_invoice', undefined], ['credit_note', 'BLIS/CN/26-27/00001']] as const) {
          const js = documentOperationId(kind, spelling, extra);
          const pg = (await client.query(
            `select extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, $1::text || ':' || $2::uuid::text || coalesce(':' || $3::text, '')) as id`,
            [kind, spelling, extra ?? null])).rows[0].id as string;
          expect(js, `${kind} ${spelling}`).toBe(pg);
        }
      }
    });

    it('a credit note\'s document is stored with the rule on, at the id that carries its number, and replaced in place the second time', async () => {
      await undoing(async () => {
        const credit = createCreditNoteService(runnerAs(meena));
        const cn = await credit.generateFull({ accountId: teamId, customerInvoiceId: invoice954, reasonCode: 'duplicate_invoice' });
        const number = (await credit.issue({ accountId: teamId, creditNoteId: cn.id })).credit_note.credit_note_number as string;
        expect((await client.query(`select convalidated from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = $1`,
          [RESERVED_ID_CHECK])).rows[0]?.convalidated, 'the rule is on, so the credit note branch of the constraint is what admits this').toBe(true);
        const first = await asMeena().generateCreditNote(teamId, cn.id);
        expect(first).toHaveLength(1);
        expect(first[0]).toMatchObject({ kind: 'credit_note', document_number: number, regenerated: false,
          operation_id: documentOperationId('credit_note', lr['000954']!, number) });
        const second = await asMeena().generateCreditNote(teamId, cn.id);
        expect(second[0]).toMatchObject({ id: first[0]!.id, regenerated: true });
      });
    });

    it('generating from the lorry receipt id in another spelling lands on the one document and does not add a second', async () => {
      await undoing(async () => {
        const first = await asPriya().generateLorryReceipt(teamId, lr['000954']!);
        const again = await asPriya().generateLorryReceipt(teamId, lr['000954']!.toUpperCase());
        expect(again.id).toBe(first.id);
        expect(again.regenerated).toBe(true);
        expect((await client.query(`select count(*)::int as n from public.lr_documents where house_record_id=$1 and kind='lr'`, [lr['000954']])).rows[0].n).toBe(1);
      });
    });

    /* The cases below plant a row at the slot, which a database that has not taken dom173 yet can hold, and show that store()
       still refuses to write into it. */
    for (const [who, kind] of FILINGS) {
      it(`a ${kind} planted by ${who} at the invoice's operation id before dom173 is not stored into, and nobody reads the invoice there`, async () => {
        expect(invoice954, 'needs the invoice the tax invoice block above issued').not.toBe('');
        await undoing(async () => {
          await withNoStoredInvoiceCopy();
          const filed = await plantLegacyRow(filer[who]!(), kind, lr['000954']!, documentOperationId('tax_invoice', lr['000954']!));
          expect(filed.kind, 'the seat\'s own INSERT was admitted: that is the premise').toBe(kind);

          const outcome = await settle(asMeena().generateTaxInvoice(teamId, invoice954));

          // 1 · where the invoice's bytes are, and who can read them there
          expect.soft(named((await holders(invoice954Number)).filter((h) => h.kind !== 'tax_invoice')),
            'the invoice must not be left inside a document of another kind').toEqual([]);
          expect.soft(named(await readableBy(ravi, lr['000954']!, invoice954Number)),
            'a driver must not be able to read the invoice').toEqual([]);
          // 2 · the row the seat filed is exactly as filed
          expect.soft(await stored(filed.id), 'the row in the way is left as it was').toEqual(
            { kind, origin: 'uploaded', house_record_id: lr['000954'], body: FILED_AHEAD });
          // 3 · and the refusal is loud, and names the document it could not store and the row in the way
          expect(outcome.error, 'storing over a row that is not that document is an error').toBeInstanceOf(DocumentCollisionError);
          const e = outcome.error as DocumentCollisionError;
          expect(e.kind).toBe('tax_invoice');
          expect(e.operationId).toBe(documentOperationId('tax_invoice', lr['000954']!));
          expect(e.held).toEqual({ id: filed.id, kind, origin: 'uploaded', house_record_id: lr['000954'] });
          for (const part of [invoice954Number, 'BLIS/MAA/26/000954', filed.id, kind]) expect(e.message, part).toContain(part);
        });
      });
    }

    it('a planted row: store() refuses again on every retry, and a retry changes nothing', async () => {
      await undoing(async () => {
        await withNoStoredInvoiceCopy();
        const filed = await plantLegacyRow(ravi, 'other', lr['000954']!, documentOperationId('tax_invoice', lr['000954']!));
        for (let attempt = 1; attempt <= 3; attempt++) {
          const outcome = await settle(asMeena().generateTaxInvoice(teamId, invoice954));
          expect(outcome.error, `attempt ${attempt}`).toBeInstanceOf(DocumentCollisionError);
        }
        expect(named(await holders(invoice954Number))).toEqual([]);
        expect(await stored(filed.id)).toEqual({ kind: 'other', origin: 'uploaded', house_record_id: lr['000954'], body: FILED_AHEAD });
      });
    });

    it('a planted row: the invoice is stored, as a new document of its own kind, once the row in the way is gone', async () => {
      await undoing(async () => {
        await withNoStoredInvoiceCopy();
        const filed = await plantLegacyRow(ravi, 'other', lr['000954']!, documentOperationId('tax_invoice', lr['000954']!));
        expect((await settle(asMeena().generateTaxInvoice(teamId, invoice954))).error).toBeInstanceOf(DocumentCollisionError);

        // the row is removed (authenticated holds no DELETE on this table, by design, and no route does it)
        await client.query(`delete from public.lr_documents where id=$1`, [filed.id]);

        const docs = await asMeena().generateTaxInvoice(teamId, invoice954);
        expect(docs).toHaveLength(1);
        expect(docs[0]!.kind).toBe('tax_invoice');
        expect(docs[0]!.regenerated).toBe(false);
        expect(docs[0]!.id).not.toBe(filed.id);
        expect((await holders(invoice954Number)).map((h) => h.kind)).toEqual(['tax_invoice']);
      });
    });

    it('a planted row: the invoice is stored once the row in the way has been given a fresh operation id, and the row survives as it was filed', async () => {
      await undoing(async () => {
        await withNoStoredInvoiceCopy();
        const filed = await plantLegacyRow(ravi, 'other', lr['000954']!, documentOperationId('tax_invoice', lr['000954']!));
        expect((await settle(asMeena().generateTaxInvoice(teamId, invoice954))).error).toBeInstanceOf(DocumentCollisionError);

        // the gentler remedy, which keeps the row as evidence: take it off the id the error names
        await client.query(`update public.lr_documents set operation_id = gen_random_uuid() where id=$1`, [filed.id]);

        const docs = await asMeena().generateTaxInvoice(teamId, invoice954);
        expect(docs[0]).toMatchObject({ kind: 'tax_invoice', regenerated: false });
        expect(docs[0]!.id).not.toBe(filed.id);
        expect(await stored(filed.id)).toEqual({ kind: 'other', origin: 'uploaded', house_record_id: lr['000954'], body: FILED_AHEAD });
      });
    });

    it('is not a difference an ordinary regeneration meets: the same document is still replaced in place', async () => {
      await undoing(async () => {
        const first = await asMeena().generateTaxInvoice(teamId, invoice954);
        const again = await asMeena().generateTaxInvoice(teamId, invoice954);
        expect(again[0]!.id).toBe(first[0]!.id);
        expect(again[0]!.regenerated).toBe(true);
        expect((await client.query(
          `select count(*)::int as n from public.lr_documents where house_record_id=$1 and kind='tax_invoice'`, [lr['000954']])).rows[0].n).toBe(1);
      });
    });

    it('a planted row: the air waybill copy is protected the same way', async () => {
      await undoing(async () => {
        const opId = documentOperationId('mawb', lr['000954']!);
        await client.query(`delete from public.lr_documents where account_id=$1 and operation_id=$2`, [teamId, opId]);
        const filed = await plantLegacyRow(ravi, 'other', lr['000954']!, opId);
        const outcome = await settle(asPriya().generateAirWaybillCopy(teamId, lr['000954']!));
        expect.soft(await stored(filed.id), 'the row in the way is left as it was').toEqual(
          { kind: 'other', origin: 'uploaded', house_record_id: lr['000954'], body: FILED_AHEAD });
        expect(outcome.error).toBeInstanceOf(DocumentCollisionError);
      });
    });

    it('a planted row: a credit note\'s document is protected too, whose operation id also carries the credit note\'s own number', async () => {
      await undoing(async () => {
        const credit = createCreditNoteService(runnerAs(meena));
        const cn = await credit.generateFull({ accountId: teamId, customerInvoiceId: invoice954, reasonCode: 'duplicate_invoice' });
        const number = (await credit.issue({ accountId: teamId, creditNoteId: cn.id })).credit_note.credit_note_number as string;
        const opId = documentOperationId('credit_note', lr['000954']!, number);
        const filed = await plantLegacyRow(ravi, 'other', lr['000954']!, opId);

        const outcome = await settle(asMeena().generateCreditNote(teamId, cn.id));
        expect.soft(named((await holders(number)).filter((h) => h.kind !== 'credit_note')),
          'the credit note must not be left inside a document of another kind').toEqual([]);
        expect.soft(named(await readableBy(ravi, lr['000954']!, number)), 'a driver must not be able to read the credit note').toEqual([]);
        expect(outcome.error).toBeInstanceOf(DocumentCollisionError);
        expect((outcome.error as DocumentCollisionError).held).toMatchObject({ id: filed.id, kind: 'other' });

        // and the ordinary path through the same statement, which no other test in the repository takes:
        // stored once the row in the way is gone, and replaced in place the second time
        await client.query(`delete from public.lr_documents where id=$1`, [filed.id]);
        const first = await asMeena().generateCreditNote(teamId, cn.id);
        expect(first).toHaveLength(1);
        expect(first[0]).toMatchObject({ kind: 'credit_note', document_number: number, regenerated: false });
        const second = await asMeena().generateCreditNote(teamId, cn.id);
        expect(second[0]).toMatchObject({ id: first[0]!.id, regenerated: true });
      });
    });

    it('a planted row: says so when the row in the way is one the session may not read, and names it to a session that may', async () => {
      // Finance files a tax_invoice-kind row at the lorry receipt's operation id. A driver, who may not see
      // money kinds (dom102), cannot read it; an operations manager can. Both are refused, and neither is
      // told more than its own session can read. The statement's WHERE is decided BEFORE row-level security
      // looks at the stored row, so for the driver it returns nothing rather than raising 42501 (the old
      // statement, with no WHERE, raised 42501 here). Measured on a minimal table on PostgreSQL 15, 17 and 18
      // with the same result; if a later version reverses the order the driver gets 42501 from the statement
      // itself, which is just as loud, and this is the case that will say so.
      await undoing(async () => {
        const opId = documentOperationId('lr', lr['000954']!);
        await client.query(`delete from public.lr_documents where account_id=$1 and operation_id=$2`, [teamId, opId]);
        const filed = await plantLegacyRow(meena, 'tax_invoice', lr['000954']!, opId);

        const blind = await settle(createDocumentService(runnerAs(ravi)).generateLorryReceipt(teamId, lr['000954']!));
        expect(blind.error).toBeInstanceOf(DocumentCollisionError);
        expect((blind.error as DocumentCollisionError).held).toBeNull();
        expect((blind.error as Error).message).toContain('a row this session cannot read');
        expect((blind.error as Error).message).not.toContain(filed.id);

        const sighted = await settle(asPriya().generateLorryReceipt(teamId, lr['000954']!));
        expect(sighted.error).toBeInstanceOf(DocumentCollisionError);
        expect((sighted.error as DocumentCollisionError).held).toMatchObject({ id: filed.id, kind: 'tax_invoice' });
        expect(await stored(filed.id)).toEqual({ kind: 'tax_invoice', origin: 'uploaded', house_record_id: lr['000954'], body: FILED_AHEAD });
      });
    });

    it('a planted row: does not put one lorry receipt into a document of the right kind filed against another', async () => {
      // The row is the right KIND and sits at the right operation id, but it belongs to LR 000953. A
      // check on kind alone would let 000954's receipt in, and the portal would offer it to 000953's customer.
      await undoing(async () => {
        const opId = documentOperationId('lr', lr['000954']!);
        await client.query(`delete from public.lr_documents where account_id=$1 and operation_id=$2`, [teamId, opId]);
        const filed = await plantLegacyRow(ravi, 'lr', lr['000953']!, opId);
        const outcome = await settle(asPriya().generateLorryReceipt(teamId, lr['000954']!));
        expect.soft(named((await holders('BLIS/MAA/26/000954')).filter((h) => h.house_record_id === lr['000953'])),
          'LR 000954\'s receipt must not be filed against LR 000953').toEqual([]);
        expect.soft(await stored(filed.id), 'the row in the way is left as it was').toEqual(
          { kind: 'lr', origin: 'uploaded', house_record_id: lr['000953'], body: FILED_AHEAD });
        expect(outcome.error).toBeInstanceOf(DocumentCollisionError);
        expect((outcome.error as DocumentCollisionError).held).toMatchObject({ id: filed.id, kind: 'lr', house_record_id: lr['000953'] });
      });
    });
  });

  /* ── what the customer sees ─────────────────────────────────────────────── */

  describe('the portal, through the door migration 035 already built', () => {
    it('turns an accurate apology into an available document, and nothing else changes', async () => {
      const now = await portalDocs('BLIS/MAA/26/000954');
      expect(now.map((x: any) => x.kind)).toEqual(['lr', 'mawb', 'pod', 'tax_invoice']);
      expect(now.every((x: any) => x.available)).toBe(true);
      expect(now.every((x: any) => x.unavailable_reason === null)).toBe(true);
      const lrRow = now.find((x: any) => x.kind === 'lr');
      expect(lrRow.content_type).toBe('text/html; charset=utf-8');
      expect(lrRow.byte_size).toBeGreaterThan(4_000);
    });

    it('still says why, accurately, for a document that genuinely cannot exist yet', async () => {
      // Inside the rolled-back transaction, take 000950 back to having no documents at all. Stated
      // rather than assumed: a database where /doc/backfill has already run (docRoutes commits one)
      // would otherwise make this assertion depend on which suite ran first.
      await client.query(`delete from public.lr_documents where house_record_id=$1`, [lr['000950']]);
      const rows = await portalDocs('BLIS/MAA/26/000950');   // draft, no flight, never invoiced
      const by = (k: string) => rows.find((x: any) => x.kind === k);
      expect(by('mawb').available).toBe(false);
      expect(by('mawb').unavailable_reason).toContain('once the shipment is on a flight');
      expect(by('tax_invoice').available).toBe(false);
      expect(by('tax_invoice').unavailable_reason).toContain('once the shipment has been invoiced');
      expect(by('pod').available).toBe(false);
      // and the LR receipt, which CAN be generated, says it has not been - not that nothing can produce it
      expect(by('lr').available).toBe(false);
      expect(by('lr').unavailable_reason).toContain('has not been generated yet');
      expect(by('lr').unavailable_reason).not.toContain('not produced by the platform');
    });

    it('names an issued invoice whose printable copy has not been prepared', async () => {
      // 000954 HAS an issued invoice. Take away only the rendered copy: the customer must be told
      // the invoice exists and its printable copy does not, rather than "available once invoiced".
      await client.query(`delete from public.lr_documents where house_record_id=$1 and kind='tax_invoice'`, [lr['000954']]);
      const ti = (await portalDocs('BLIS/MAA/26/000954')).find((x: any) => x.kind === 'tax_invoice');
      expect(ti.available).toBe(false);
      expect(ti.unavailable_reason).toContain(invoice954Number);
      expect(ti.unavailable_reason).toContain('has not been prepared yet');
      expect(ti.unavailable_reason).not.toContain('not produced by the platform');
      await asMeena().generateTaxInvoice(teamId, invoice954);
      expect((await portalDocs('BLIS/MAA/26/000954')).find((x: any) => x.kind === 'tax_invoice').available).toBe(true);
    });

    it('serves the customer their own document, and refuses the customer next door by exact id', async () => {
      const docs = await portalDocs('BLIS/MAA/26/000954');
      const lrDoc = docs.find((x: any) => x.kind === 'lr');

      const mine = await runnerAs(coastalUser)(
        `select kind, content_type, byte_size, bytes from public.portal_document_bytes($1)`, [lrDoc.id]);
      expect(mine.rows[0].kind).toBe('lr');
      expect(Buffer.from(mine.rows[0].bytes).toString('utf8')).toContain('BLIS/MAA/26/000954');
      expect(mine.rows[0].byte_size).toBe(lrDoc.byte_size);

      await expect(runnerAs(kaveriUser)(`select * from public.portal_document_bytes($1)`, [lrDoc.id]))
        .rejects.toThrow(/not yours/);
    });

    it('refuses a document that has no bytes, rather than serving an empty file', async () => {
      const rows = await portalDocs('BLIS/MAA/26/000950');
      const missing = rows.find((x: any) => x.kind === 'mawb');
      await expect(runnerAs(coastalUser)(`select * from public.portal_document_bytes($1)`, [missing.id]))
        .rejects.toThrow(/not available yet/);
    });

    it('never lets a customer touch public.lr_documents directly', async () => {
      const seen = await runnerAs(coastalUser)(`select count(*)::int as n from public.lr_documents`, []);
      expect(seen.rows[0].n).toBe(0);
    });
  });

  /* ── the whole tenant in one call ───────────────────────────────────────── */

  describe('backfill', () => {
    // 25-Aug: backfill() is a sequential await per LR/MAWB with no batching (61 LRs, 27 with a
    // MAWB here), so its wall-clock scales with round-trip latency, not row count. Standalone,
    // isolated, it measured 28.2s + 33.7s = 61.9s over the Engine's Tailscale path - already past
    // the old 60s ceiling on this ONE test, which wraps both calls. Inside the full clean-room run
    // it then timed out again at 150s: `ping` to the Engine over that path measured 22-81ms with a
    // 22ms stddev and was actively getting worse across the session (33ms avg, then 47ms avg twenty
    // minutes later) while `engine_ops health` showed the Engine itself idle (load ~1.0, 21GB free)
    // - the variable is the network path, not the server or this code. Not a regression: nothing
    // that touches documentService.ts or the Broekman Demo seed changed, and every other suite in
    // the same run passed. 300s is a deliberately generous margin against a THIRD-PARTY relay
    // that measurably degrades mid-session, not a claim about how long the operation should take -
    // this test should be re-timed from a direct LAN connection once one is available, and that
    // number, not this one, is what a tighter ceiling should be set from.
    it('renders what is missing, is safe to re-run, and adds no rows the second time', { timeout: 300_000 }, async () => {
      const first = await asPriya().backfill(teamId);
      expect(first.lr).toBeGreaterThan(10);
      expect(first.mawb).toBeGreaterThan(0);
      const n1 = (await client.query(`select count(*)::int as n from public.lr_documents where origin='generated'`)).rows[0].n;
      const second = await asPriya().backfill(teamId);
      const n2 = (await client.query(`select count(*)::int as n from public.lr_documents where origin='generated'`)).rows[0].n;
      expect(second.lr).toBe(first.lr);
      expect(n2).toBe(n1);
    });

    it('a planted row: backfill names a document it could not store, and leaves the row in its way as it was', { timeout: 300_000 }, async () => {
      // backfill carries on past an LR it cannot render and counts it as skipped. A slot held by a row
      // that is not the receipt is not a data problem, and a count that says nothing about which slot
      // is how it would be missed, so the result names it.
      await undoing(async () => {
        const opId = documentOperationId('lr', lr['000955']!);
        await client.query(`delete from public.lr_documents where account_id=$1 and operation_id=$2`, [teamId, opId]);
        const filed = await plantLegacyRow(ravi, 'other', lr['000955']!, opId);

        const out = await asPriya().backfill(teamId);

        expect(out.collisions).toEqual([{ kind: 'lr', lr_number: 'BLIS/MAA/26/000955', operation_id: opId, held_id: filed.id, held_kind: 'other' }]);
        expect(out.skipped).toBeGreaterThanOrEqual(1);
        expect((await client.query(`select kind, convert_from(bytes, 'UTF8') as body from public.lr_documents where id=$1`, [filed.id])).rows[0])
          .toEqual({ kind: 'other', body: FILED_AHEAD });
      });
    });

    it('renders nothing for the carrier next door', { timeout: 30_000 }, async () => {
      const out = await createDocumentService(runnerAs(otherOwner)).backfill(otherId);
      expect(out.lr).toBe(1);                        // the other tenant's single isolation LR
      const mine = (await client.query(
        `select count(*)::int as n from public.lr_documents where account_id=$1 and origin='generated'`, [otherId])).rows[0].n;
      expect(mine).toBe(1);
    });
  });
});
