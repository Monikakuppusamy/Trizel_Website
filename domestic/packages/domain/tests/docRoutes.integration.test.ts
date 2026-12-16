/**
 * TRZ-DOC · the document routes over HTTP, black-box, against a running demo API
 * (TRIZEL_API_BASE) on the clean-room database with scripts/seed-demo.sql applied.
 *
 * This suite COMMITS. It is the one that proves the whole promise end to end — an operator
 * generates a document, and the customer's own portal page stops apologising and offers it — and
 * that cannot be shown inside a transaction that is rolled back. It therefore runs LAST in
 * scripts/cleanroom-verify.sh, after the demo-API suite (which owns the portal's "three documents
 * do not exist yet" assertions on a freshly seeded database) has already run.
 *
 * It lives in packages/domain/tests and NOT in packages/demo-api for exactly that reason: a file in
 * packages/demo-api is picked up by `vitest run packages/demo-api` and would race the portal suite
 * for the same fixture's state. Same reason comRoutes.integration.test.ts lives here.
 *
 * The service-level proof (models, permissions, isolation, idempotency) is
 * packages/domain/tests/documentService.integration.test.ts, which rolls back. This one is about
 * the wire: status codes, content types, and the customer's page.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { documentOperationId } from '../src/documentService';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DB);
const V = { 'x-contract-version': '2' };

async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }),
  });
  expect(r.status, `login ${u}`).toBe(200);
  return r.json();
}
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
const get = (tok: string, path: string) => fetch(`${BASE}${path}`, { headers: H(tok) });
const post = (tok: string, path: string, body?: unknown) =>
  fetch(`${BASE}${path}`, { method: 'POST', headers: H(tok), body: JSON.stringify(body ?? {}) });

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

/** What is planted ahead of a generated document in these tests: a marker, so a change to the row shows. */
const FILED_AHEAD = 'FILED-AHEAD-OF-THE-DOCUMENT';

/** The constraint dom173 puts on public.lr_documents: a version-5 operation id is the generated document's own. */
const RESERVED_ID_CHECK = 'lr_documents_generated_id_reserved';

/** The migration that puts the rule on, read by path so that the cases below can run it with the real psql. */
const DOM173_PATH = fileURLToPath(
  new URL('../../../../apps/web/supabase/migrations/20260823200113_dom173_reserve_generated_document_ids.sql', import.meta.url));

/** The migration file applied the way whoever deploys it would apply it: the real psql, `-f`, with the options given. */
function applyDom173(options: string[] = []) {
  const r = spawnSync('psql', ['-X', '-q', ...options, '-d', DB!, '-f', DOM173_PATH], { encoding: 'utf8' });
  if (r.error) throw r.error;
  return { status: r.status, stderr: r.stderr };
}

/** The constraint as it stands: null when it is not there. */
const ruleState = () => withDb(async (pg) => (await pg.query(
  `select c.convalidated, obj_description(c.oid, 'pg_constraint') is not null as commented
     from pg_constraint c where c.conrelid = 'public.lr_documents'::regclass and c.conname = $1`, [RESERVED_ID_CHECK])).rows[0] ?? null);

/**
 * Run `body` with a row of another kind planted at one document's operation id, on a database that has not taken dom173 yet. dom173
 * refuses to let anyone file such a row, so this makes the one that such a database can hold: in one transaction the constraint comes
 * off, any document already holding the slot (a database this suite has run on before) is given a fresh operation id for the duration,
 * and the row goes in. This suite COMMITS, so the clean-up is not optional and runs in a finally, whatever the assertions say: first
 * the data (the planted row is removed and the displaced document comes home), then the rule, which is put back by applying the
 * migration file itself, so that the constraint is exactly what the migration defines, comment included. The rule is put back only if
 * it was there to begin with.
 */
async function withPlantedRow<T>(
  a: { kind: 'lr' | 'mawb' | 'tax_invoice'; houseRecordId: string },
  body: (planted: { opId: string; filed: string }) => Promise<T>,
): Promise<T> {
  const opId = documentOperationId(a.kind, a.houseRecordId);
  let displaced: string | null = null;
  let hadRule = false;
  const filed = await withDb(async (pg) => {
    await pg.query('begin');
    try {
      hadRule = (await pg.query(
        `select 1 from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = $1`, [RESERVED_ID_CHECK])).rowCount === 1;
      if (hadRule) {
        // The rule is put back by applying the migration file with psql, so be sure that can run BEFORE the rule comes off: a restore
        // that cannot run would leave the database without the constraint.
        if (!existsSync(DOM173_PATH)) throw new Error(`cannot plant a row: the rule could not be put back, ${DOM173_PATH} does not exist`);
        const probe = spawnSync('psql', ['-X', '-q', '-d', DB!, '-c', 'select 1'], { encoding: 'utf8' });
        if (probe.error || probe.status !== 0) throw new Error(`cannot plant a row: the rule could not be put back, psql cannot connect to ${DB}: ${probe.stderr ?? probe.error}`);
      }
      await pg.query(`alter table public.lr_documents drop constraint if exists ${RESERVED_ID_CHECK}`);
      const held = (await pg.query(
        `select id from public.lr_documents where operation_id = $1::uuid
            and account_id = (select account_id from public.house_records where id = $2::uuid)`, [opId, a.houseRecordId])).rows[0];
      if (held) {
        displaced = held.id;
        await pg.query(`update public.lr_documents set operation_id = gen_random_uuid() where id = $1::uuid`, [held.id]);
      }
      const id = (await pg.query(
        `insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
         select hr.account_id, hr.id, 'other', $2::uuid, 'text/html', $3::int, $4::bytea, 'uploaded'
           from public.house_records hr where hr.id = $1::uuid
         returning id`, [a.houseRecordId, opId, FILED_AHEAD.length, Buffer.from(FILED_AHEAD)])).rows[0].id as string;
      await pg.query('commit');
      return id;
    } catch (e) { await pg.query('rollback'); throw e; }
  });
  try {
    return await body({ opId, filed });
  } finally {
    await withDb(async (pg) => {
      await pg.query('begin');
      try {
        await pg.query(`delete from public.lr_documents where id = $1::uuid`, [filed]);
        if (displaced) await pg.query(`update public.lr_documents set operation_id = $1::uuid where id = $2::uuid`, [opId, displaced]);
        await pg.query('commit');
      } catch (e) { await pg.query('rollback'); throw e; }
    });
    if (hadRule) {
      // dom173 gives up after 5 seconds when another session holds lr_documents (55P03). Under a plain `vitest run` the other
      // database suites run beside this one and can hold it for that long, so a refusal of the lock is tried again rather than
      // leaving the shared database without the rule. Any other failure is thrown at once.
      let back = applyDom173(['-v', 'ON_ERROR_STOP=1']);
      for (let tries = 1; back.status !== 0 && /55P03|not granted within 5 seconds/.test(back.stderr) && tries < 6; tries++) {
        back = applyDom173(['-v', 'ON_ERROR_STOP=1']);
      }
      if (back.status !== 0) throw new Error(`the rule could not be put back (psql exit ${back.status}): ${back.stderr}`);
    }
  }
}

/** Plant a row, POST to the route that stores the document, read the row back, and put everything as it was. */
const postOverPlantedRow = (a: { kind: 'lr' | 'mawb' | 'tax_invoice'; houseRecordId: string; path: string; token: string }) =>
  withPlantedRow(a, async ({ filed }) => {
    const response = await post(a.token, a.path);
    const body = await response.json();
    const row = await withDb(async (pg) => (await pg.query(
      `select kind, origin, convert_from(bytes, 'UTF8') as body from public.lr_documents where id = $1::uuid`, [filed])).rows[0]);
    return { status: response.status, body, row, filed };
  });

let priya: any, meena: any, suresh: any, coastal: any, kaveri: any, otherOps: any;
let lr954 = '', lr950 = '', lr952 = '', lr983 = '', lrOther = '';

d('TRZ-DOC · the document routes, and a portal page that stops apologising', () => {
  beforeAll(async () => {
    priya = await login('priya', 'ops');
    meena = await login('meena', 'invoice');
    suresh = await login('suresh', 'deliver');
    coastal = await login('coastal', 'portal');
    kaveri = await login('kaveri', 'portal');
    otherOps = await login('other_ops', 'control');
    await withDb(async (pg) => {
      const team = (await pg.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
      const other = (await pg.query(`select id from public.accounts where slug='other-lsp-demo'`)).rows[0].id;
      lr954 = (await pg.query(`select id from public.house_records where account_id=$1 and lr_number='BLIS/MAA/26/000954'`, [team])).rows[0].id;
      lr950 = (await pg.query(`select id from public.house_records where account_id=$1 and lr_number='BLIS/MAA/26/000950'`, [team])).rows[0].id;
      lr952 = (await pg.query(`select id from public.house_records where account_id=$1 and lr_number='BLIS/MAA/26/000952'`, [team])).rows[0].id;
      // TRZ-DOC's own LR, from its own block (000983-000984). Issuing an invoice ADVANCES an LR to
      // `invoiced`, and under the LR MUTATION OWNERSHIP rule in scripts/seed-demo.sql only the suite
      // that owns the block may advance a number. This suite therefore invoices 000983 and never a
      // portal LR, so it and packages/demo-api/portal.integration.test.ts pass in either order.
      lr983 = (await pg.query(`select id from public.house_records where account_id=$1 and lr_number='BLIS/MAA/26/000983'`, [team])).rows[0].id;
      lrOther = (await pg.query(`select id from public.house_records where account_id=$1 limit 1`, [other])).rows[0].id;
    });
  });

  /* ── generating ──────────────────────────────────────────────────────────── */

  describe('generating', () => {
    it('renders a lorry receipt as an A4 print page and stores it', async () => {
      const r = await post(priya.access_token, `/doc/lr/${lr954}`);
      expect(r.status).toBe(201);
      const { document } = await r.json();
      expect(document.kind).toBe('lr');
      expect(document.document_number).toBe('BLIS/MAA/26/000954');
      expect(document.content_type).toBe('text/html; charset=utf-8');
      expect(document.regenerated).toBe(false);
      expect(document.identifiers_verified).toBe(false);      // the demo GSTIN is still invented
      expect(document.byte_size).toBeGreaterThan(4_000);
    });

    it('regenerating answers 200 and replaces the same document', async () => {
      const r = await post(priya.access_token, `/doc/lr/${lr954}`);
      expect(r.status).toBe(200);
      const { document } = await r.json();
      expect(document.regenerated).toBe(true);
      const n = await withDb(async (pg) => (await pg.query(
        `select count(*)::int as n from public.lr_documents where house_record_id=$1 and kind='lr'`, [lr954])).rows[0].n);
      expect(n).toBe(1);
    });

    it('renders the air waybill record, and refuses one for a shipment with no flight', async () => {
      const ok = await post(priya.access_token, `/doc/mawb/${lr954}`);
      expect(ok.status).toBe(201);
      expect((await ok.json()).document.document_number).toBe('098-44556677');

      const no = await post(priya.access_token, `/doc/mawb/${lr950}`);
      expect(no.status).toBe(409);
      expect((await no.json()).message).toMatch(/no master air waybill yet/);
    });

    it('refuses another carrier\'s LR with a 404, never a document', async () => {
      expect((await post(priya.access_token, `/doc/lr/${lrOther}`)).status).toBe(404);
      expect((await post(otherOps.access_token, `/doc/lr/${lr954}`)).status).toBe(404);
    });

    it('answers 409 for a lorry receipt whose slot is held by a row planted before dom173, and stores nothing over it', async () => {
      const r = await postOverPlantedRow({ kind: 'lr', houseRecordId: lr950, path: `/doc/lr/${lr950}`, token: priya.access_token });
      expect(r.status).toBe(409);
      expect(r.body.error).toBe('DocumentCollisionError');
      expect(r.body.message).toContain('BLIS/MAA/26/000950');
      expect(r.body.message).toContain(r.filed);
      expect(r.row, 'the row in the way is left as it was filed').toEqual({ kind: 'other', origin: 'uploaded', body: FILED_AHEAD });
    });

    it('answers 409 for an air waybill copy whose slot is held by a planted row, the same way', async () => {
      const r = await postOverPlantedRow({ kind: 'mawb', houseRecordId: lr954, path: `/doc/mawb/${lr954}`, token: priya.access_token });
      expect(r.status).toBe(409);
      expect(r.body.error).toBe('DocumentCollisionError');
      expect(r.body.message).toContain('098-44556677');
      expect(r.row).toEqual({ kind: 'other', origin: 'uploaded', body: FILED_AHEAD });
    });

    it('serves the bytes back to an LSP session as printable HTML', async () => {
      const list = await (await get(priya.access_token, `/doc/lr/${lr954}/documents`)).json();
      expect(list.documents.map((x: any) => x.kind).sort()).toEqual(['lr', 'mawb', 'pod_photo']);
      const lrDoc = list.documents.find((x: any) => x.kind === 'lr');
      expect(lrDoc.origin).toBe('generated');
      expect(lrDoc.render_version).toBe('trizel.document.render/1');

      const file = await get(priya.access_token, `/doc/documents/${lrDoc.id}/file`);
      expect(file.status).toBe(200);
      expect(file.headers.get('content-type')).toBe('text/html; charset=utf-8');
      const html = await file.text();
      expect(html).toContain('@page { size: A4 portrait;');
      expect(html).toContain('BLIS/MAA/26/000954');
      expect(html).toContain('PLACEHOLDER REGISTRATION NUMBERS');
    });
  });

  /* ── the photo route and a generated document's slot ───────────────────── */

  describe('the photo route and a generated document\'s slot', () => {
    /* POST /photos/chunk files a pod_photo at whatever operation id the client sends, and the operation id of a generated
       document is computed from the lorry receipt, so a delivery seat could hold a document's slot with six bytes of JPEG:
       the chunk was answered 200 and the document then answered 409 on every attempt. Measured on 18 Oct 2026 for the
       receipt of 000952 (and for a tax invoice's id, which the route does not look at either). The route now refuses an id in
       the space reserved for generated documents (a version-5 uuid) with 400, before it stages anything, and the database
       refuses the INSERT itself for every other writer (dom173). */
    const JPEG = Buffer.from([0xff, 0xd8, 0x00, 0x00, 0xff, 0xd9]);
    const chunk = (op: string, total = JPEG.length) =>
      fetch(`${BASE}/photos/chunk?op=${encodeURIComponent(op)}&lr=${lr952}&offset=0&total=${total}`, {
        method: 'POST', headers: { ...V, authorization: `Bearer ${suresh.access_token}`, 'content-type': 'text/plain' }, body: JPEG.toString('base64') });
    /** What this account holds at an operation id, by kind, and whether a staging row waits there. */
    const atSlot = (opId: string) => withDb(async (pg) => ({
      rows: (await pg.query(
        `select kind, origin from public.lr_documents
          where operation_id = $1::uuid and account_id = (select account_id from public.house_records where id = $2::uuid) order by kind`, [opId, lr952])).rows,
      staged: (await pg.query(
        `select count(*)::int as n from public.photo_upload_staging
          where operation_id = $1::uuid and account_id = (select account_id from public.house_records where id = $2::uuid)`, [opId, lr952])).rows[0].n as number,
    }));
    /** Take back what a chunk of THIS test could have filed (nothing, once the route refuses it), and only that. */
    const sweep = (opId: string) => withDb(async (pg) => {
      await pg.query(`delete from public.lr_documents where operation_id = $1::uuid and kind <> 'lr' and house_record_id = $2::uuid`, [opId, lr952]);
      await pg.query(`delete from public.photo_upload_staging where operation_id = $1::uuid and house_record_id = $2::uuid`, [opId, lr952]);
    });

    // This case ends by storing 000952's lorry receipt, as the generating cases above do for 000954; it is a committing suite, and the
    // backfill case at the end stores every receipt anyway. What a chunk could have filed (nothing, once the route refuses it) is swept.
    it('refuses a chunk filed at a lorry receipt\'s operation id, files nothing, and the receipt is then stored', async () => {
      const opId = documentOperationId('lr', lr952);
      try {
        const r = await chunk(opId);
        const body = await r.json();
        expect(r.status, JSON.stringify(body)).toBe(400);
        expect(body.error).toBe('reserved_operation_id');
        expect(body.message).toContain(opId);

        const held = await atSlot(opId);
        expect(held.rows.filter((x: any) => x.kind !== 'lr'), 'no photo was filed at the slot').toEqual([]);
        expect(held.staged, 'and nothing was staged for it').toBe(0);

        const stored = await post(priya.access_token, `/doc/lr/${lr952}`);
        expect([200, 201], `the receipt is stored (${stored.status})`).toContain(stored.status);
        expect((await stored.json()).document).toMatchObject({ kind: 'lr', document_number: 'BLIS/MAA/26/000952' });
        expect((await atSlot(opId)).rows).toEqual([{ kind: 'lr', origin: 'generated' }]);
      } finally { await sweep(opId); }
    });

    it('refuses the id of every other generated document too, however it is spelled', async () => {
      const ids = [
        ['an air waybill copy', documentOperationId('mawb', lr954)],
        ['a tax invoice', documentOperationId('tax_invoice', lr983)],
        ['a credit note whose number does not exist yet', documentOperationId('credit_note', lr983, 'BLIS/CN/26-27/99999')],
        ['a lorry receipt, upper case', documentOperationId('lr', lr952).toUpperCase()],
        ['a lorry receipt, in braces', `{${documentOperationId('lr', lr952)}}`],
        ['a lorry receipt, without hyphens', documentOperationId('lr', lr952).replace(/-/g, '')],
      ] as const;
      try {
        for (const [what, op] of ids) {
          const r = await chunk(op);
          const body = await r.json();
          expect(r.status, `${what}: ${op} -> ${JSON.stringify(body)}`).toBe(400);
          expect(body.error, what).toBe('reserved_operation_id');
        }
      } finally { for (const [, op] of ids) await sweep(op); }
    });

    it('still takes the ids the handset makes: a first chunk is staged and answered as before', async () => {
      const opId = crypto.randomUUID();
      try {
        const r = await chunk(opId, JPEG.length + 10);        // more to come, so no document is filed
        expect(r.status).toBe(200);
        expect(await r.json()).toEqual({ received: JPEG.length, complete: false });
        expect((await atSlot(opId)).staged).toBe(1);
      } finally { await sweep(opId); }
    });
  });

  /* ── the migration file, applied with the real psql ─────────────────────── */

  describe('the migration file applied with psql', () => {
    /* The service suite runs the file inside its one transaction, where the state after a failure would be the rollback's and not the
       file's. These cases run it the way it is deployed: a separate psql process on a database that holds a row which breaks the rule.
       The file adds the constraint in one block that tests every stored row, so a failure leaves the table as it was in every way of
       running it, with ON_ERROR_STOP (exit 3), without it (psql carries on and exits 0) and in one transaction. */
    it('with ON_ERROR_STOP it stops over a row that breaks the rule (exit 3), names the remedy, leaves no constraint and moves nothing, and applies once the row has another id', async () => {
      await withPlantedRow({ kind: 'tax_invoice', houseRecordId: lr950 }, async ({ opId, filed }) => {
        expect(await ruleState(), 'the rule is off, as on a database that has not taken dom173').toBeNull();
        const refused = applyDom173(['-v', 'ON_ERROR_STOP=1']);
        expect(refused.status).toBe(3);
        expect(refused.stderr).toContain('dom173');
        expect(refused.stderr).toContain('extensions.uuid_generate_v4()');
        expect(refused.stderr).toContain('ADR-014');
        expect(await ruleState(), 'nothing was left behind').toBeNull();
        expect(await withDb(async (pg) => (await pg.query(`select operation_id from public.lr_documents where id = $1::uuid`, [filed])).rows[0].operation_id),
          'and the row was not moved').toBe(opId);

        // the remedy the message names, then the same file
        await withDb((pg) => pg.query(`update public.lr_documents set operation_id = gen_random_uuid() where id = $1::uuid`, [filed]));
        const applied = applyDom173(['-v', 'ON_ERROR_STOP=1']);
        expect(applied.status, applied.stderr).toBe(0);
        expect(await ruleState()).toEqual({ convalidated: true, commented: true });
      });
    });

    it('without ON_ERROR_STOP it still leaves nothing behind: psql prints the error and exits 0, and there is no constraint, NOT VALID or otherwise', async () => {
      await withPlantedRow({ kind: 'tax_invoice', houseRecordId: lr950 }, async () => {
        const refused = applyDom173();
        expect(refused.status, 'psql without ON_ERROR_STOP carries on and exits 0').toBe(0);
        expect(refused.stderr).toContain('dom173');
        expect(await ruleState(), 'but the table is as it was: a constraint half-added is what this file refuses to leave').toBeNull();
      });
    });
  });

  /* ── the tax invoice ─────────────────────────────────────────────────────── */

  describe('the tax invoice', () => {
    let invoiceId = '', invoiceNumber = '';

    it('renders a draft for finance without storing it anywhere', async () => {
      const gen = await post(meena.access_token, '/fin/invoices', { kind: 'individual', lr_id: lr983 });
      expect(gen.status).toBe(201);
      invoiceId = (await gen.json()).invoice.id;

      const preview = await get(meena.access_token, `/doc/invoices/${invoiceId}/preview`);
      expect(preview.status).toBe(200);
      expect(preview.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(await preview.text()).toContain('DRAFT');

      const stored = await post(meena.access_token, `/doc/invoices/${invoiceId}`);
      expect(stored.status).toBe(409);
      expect((await stored.json()).error).toBe('InvoiceNotIssuedError');
    });

    it('stores an issued one, with the mandatory fields on the page', async () => {
      const issued = await post(meena.access_token, `/fin/invoices/${invoiceId}/issue`, {});
      expect(issued.status).toBe(200);
      invoiceNumber = (await issued.json()).invoice.invoice_number;
      expect(invoiceNumber).toMatch(/^BLI\/26-27\/\d{6}$/);

      const r = await post(meena.access_token, `/doc/invoices/${invoiceId}`);
      expect(r.status).toBe(201);
      const { documents } = await r.json();
      expect(documents).toHaveLength(1);
      expect(documents[0].document_number).toBe(invoiceNumber);

      const file = await get(meena.access_token, `/doc/documents/${documents[0].id}/file`);
      const html = await file.text();
      for (const v of ['TAX INVOICE', invoiceNumber, 'Place of supply', 'Amount in words',
        'IRN-ready, not filed', '996531', 'BLIS/MAA/26/000983']) {
        expect(html, v).toContain(v);
      }
      // Tamil Nadu -> Telangana: the inter-state half of docs/01 §13.1
      expect(html).toContain('Inter-state supply · IGST');
    });

    it('answers 409 for an invoice whose slot is held by a row planted before dom173, and stores nothing over it', async () => {
      const r = await postOverPlantedRow({ kind: 'tax_invoice', houseRecordId: lr983, path: `/doc/invoices/${invoiceId}`, token: meena.access_token });
      expect(r.status).toBe(409);
      expect(r.body.error).toBe('DocumentCollisionError');
      expect(r.body.message).toContain(invoiceNumber);
      expect(r.row).toEqual({ kind: 'other', origin: 'uploaded', body: FILED_AHEAD });
    });

    it('is refused to an operations seat that holds no finance permission', async () => {
      const r = await post(priya.access_token, `/doc/invoices/${invoiceId}`);
      expect(r.status).toBe(403);
      expect((await r.json()).error).toBe('PermissionDeniedError');
    });
  });

  /* ── the customer's page ─────────────────────────────────────────────────── */

  describe('the customer portal', () => {
    let shipmentId = '', docs: any[] = [];

    it('offers the lorry receipt and the air waybill it used to apologise for', async () => {
      const list = await (await get(coastal.access_token, '/portal/shipments?scope=all')).json();
      shipmentId = list.shipments.find((s: any) => s.lr_number === 'BLIS/MAA/26/000954').id;
      const detail = await (await get(coastal.access_token, `/portal/shipments/${shipmentId}`)).json();
      docs = detail.documents;

      expect(docs.map((x: any) => x.kind).sort()).toEqual(['lr', 'mawb', 'pod', 'tax_invoice']);
      // Before this lane, exactly ONE of the four had bytes. Now three do: the lorry receipt and the
      // air waybill record this suite just generated, and the POD the delivery module uploaded.
      for (const kind of ['lr', 'mawb', 'pod']) {
        const d = docs.find((x: any) => x.kind === kind);
        expect(d.available, kind).toBe(true);
        expect(d.unavailable_reason, kind).toBeNull();
        expect(d.byte_size, kind).toBeGreaterThan(0);
      }
      expect(docs.find((x: any) => x.kind === 'lr').content_type).toBe('text/html; charset=utf-8');

      // The fourth is unavailable because nobody has invoiced THIS shipment - not because nothing
      // can produce one. Finance issues an invoice and POST /doc/invoices/:id fills this row in;
      // this suite proves that on its own LR (000983) rather than by advancing a portal shipment.
      const inv = docs.find((x: any) => x.kind === 'tax_invoice');
      expect(inv.available).toBe(false);
      expect(inv.unavailable_reason).toMatch(/once the shipment has been invoiced/);
      expect(inv.unavailable_reason).not.toMatch(/not produced by the platform/);
    });

    it('downloads the lorry receipt the operator generated, as the same bytes', async () => {
      const lrDoc = docs.find((x: any) => x.kind === 'lr');
      const r = await fetch(`${BASE}/portal/documents/${lrDoc.id}/file`, { headers: H(coastal.access_token) });
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toBe('text/html; charset=utf-8');
      const html = await r.text();
      expect(Buffer.byteLength(html)).toBe(lrDoc.byte_size);
      expect(html).toContain('BLIS/MAA/26/000954');
      expect(html).toContain('@page { size: A4 portrait;');
    });

    it('downloads the air waybill record too, and it says it is not the airline original', async () => {
      for (const kind of ['mawb']) {
        const doc = docs.find((x: any) => x.kind === kind);
        const r = await fetch(`${BASE}/portal/documents/${doc.id}/file`, { headers: H(coastal.access_token) });
        expect(r.status, kind).toBe(200);
        const html = await r.text();
        expect(html, kind).toContain('@page { size: A4 portrait;');
      }
      const mawbHtml = await (await fetch(`${BASE}/portal/documents/${docs.find((x: any) => x.kind === 'mawb').id}/file`, { headers: H(coastal.access_token) })).text();
      expect(mawbHtml).toContain('not a scan of the');
    });

    it('refuses every one of them to the customer next door, named by exact id', async () => {
      for (const doc of docs.filter((x: any) => x.available)) {
        const r = await fetch(`${BASE}/portal/documents/${doc.id}/file`, { headers: H(kaveri.access_token) });
        expect(r.status, doc.kind).toBe(403);
      }
    });

    it('still says why, accurately, on a shipment whose documents cannot exist yet', async () => {
      const list = await (await get(coastal.access_token, '/portal/shipments?scope=all')).json();
      const draft = list.shipments.find((s: any) => s.lr_number === 'BLIS/MAA/26/000950');
      const detail = await (await get(coastal.access_token, `/portal/shipments/${draft.id}`)).json();
      const by = (k: string) => detail.documents.find((x: any) => x.kind === k);
      expect(by('mawb').available).toBe(false);
      expect(by('mawb').unavailable_reason).toMatch(/once the shipment is on a flight/);
      expect(by('tax_invoice').unavailable_reason).toMatch(/once the shipment has been invoiced/);
      expect(by('lr').unavailable_reason).toMatch(/has not been generated yet/);
      for (const doc of detail.documents.filter((x: any) => !x.available)) {
        const r = await fetch(`${BASE}/portal/documents/${doc.id}/file`, { headers: H(coastal.access_token) });
        expect(r.status, doc.kind).toBe(404);
      }
    });
  });

  /* ── the whole tenant ────────────────────────────────────────────────────── */

  describe('backfill', () => {
    it('renders every LR that has no receipt, and re-running adds nothing', async () => {
      const first = await (await post(priya.access_token, '/doc/backfill')).json();
      expect(first.lr).toBeGreaterThan(10);
      const before = await withDb(async (pg) => (await pg.query(
        `select count(*)::int as n from public.lr_documents where origin='generated'`)).rows[0].n);
      const second = await (await post(priya.access_token, '/doc/backfill')).json();
      const after = await withDb(async (pg) => (await pg.query(
        `select count(*)::int as n from public.lr_documents where origin='generated'`)).rows[0].n);
      expect(second.lr).toBe(first.lr);
      expect(after).toBe(before);
    });

    it('leaves the other carrier\'s tenant untouched', async () => {
      const mine = await withDb(async (pg) => (await pg.query(
        `select count(*)::int as n from public.lr_documents d
           join public.accounts a on a.id = d.account_id
          where a.slug='other-lsp-demo' and d.origin='generated'`)).rows[0].n);
      expect(mine).toBe(0);
    });
  });
});
