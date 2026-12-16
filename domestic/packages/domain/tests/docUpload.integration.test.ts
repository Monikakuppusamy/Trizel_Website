/**
 * TRZ-DOC10 · AT-SVC-014 (the upload and retrieval path) and AT-SVC-013 at the WIRE.
 *
 * The database half of AT-SVC-013 is migrations/tests/doc_access_inheritance.test.sql, 51
 * assertions on policies. This file is the other half of the same claim: that the API gives the
 * same answer Postgres does. A refusal that exists only in RLS is a refusal a caller experiences as
 * a 500 or an empty page; a refusal that exists only in the route is a refusal that any second
 * caller of the same table walks around. Both, agreeing, or neither is proven.
 *
 * IT COMMITS, AND IT CLEANS UP. Uploading is a write and there is no way to prove an upload inside
 * a rolled-back transaction over HTTP. Every row it creates is deleted in afterAll through a direct
 * `pg` connection (the harness owns the table; `authenticated` deliberately holds no DELETE grant
 * and this file never asks for one), so the suite is re-runnable on one database and leaves the
 * fixture exactly as it found it. It therefore runs LAST in scripts/cleanroom-verify.sh.
 *
 * IT USES TRZ-DOC'S OWN LR. `BLIS/MAA/26/000983` is the document lane's block (LR MUTATION
 * OWNERSHIP in scripts/seed-demo.sql). This suite ADVANCES nothing — an upload changes no LR state —
 * it only adds and removes documents against an LR the lane already owns.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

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
const upload = (tok: string, body: unknown) =>
  fetch(`${BASE}/doc/upload`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) });

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

/** A real 4-byte JPEG (SOI ... EOI), a real minimal PDF header, and an HTML page. */
const JPEG = Buffer.from([0xFF, 0xD8, 0xFF, 0xD9]);
const PDF = Buffer.from('%PDF-1.4 scanned master air waybill', 'utf8');
const HTML = Buffer.from('<h1>signed lorry receipt, returned by the customer</h1>', 'utf8');
const TIFF = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);

let priya: any, meena: any, ravi: any, suresh: any, otherOps: any;
let teamId = '', otherId = '', lr983 = '', lrOther = '';
const created: string[] = [];      // every lr_documents id this file writes, removed in afterAll

d('AT-SVC-014 · the upload and retrieval path, and AT-SVC-013 at the API', () => {
  beforeAll(async () => {
    priya = await login('priya', 'ops');           // lsp_operations_manager · documents.generate + costs.view
    meena = await login('meena', 'invoice');       // lsp_billing_specialist · documents.generate + invoices
    ravi = await login('ravi', 'pickup');          // lsp_driver            · neither
    suresh = await login('suresh', 'deliver');     // lsp_delivery_staff    · documents.view, NOT generate
    otherOps = await login('other_ops', 'control');// the rival carrier
    await withDb(async (pg) => {
      teamId = (await pg.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
      otherId = (await pg.query(`select id from public.accounts where slug='other-lsp-demo'`)).rows[0].id;
      lr983 = (await pg.query(
        `select id from public.house_records where account_id=$1 and lr_number='BLIS/MAA/26/000983'`, [teamId])).rows[0].id;
      lrOther = (await pg.query(`select id from public.house_records where account_id=$1 limit 1`, [otherId])).rows[0].id;
    });
  });

  afterAll(async () => {
    if (!created.length) return;
    await withDb(async (pg) => {
      await pg.query(`delete from public.lr_documents where id = any($1::uuid[])`, [created]);
      const left = (await pg.query(
        `select count(*)::int as n from public.lr_documents where id = any($1::uuid[])`, [created])).rows[0].n;
      expect(left, 'the suite removes every row it wrote, so it is re-runnable on one database').toBe(0);
    });
  });

  /* ═══════════════ 1 · each of the four kinds, in and back out ═══════════════ */

  describe('the four document types the proposal promises the customer', () => {
    const cases: Array<[string, Buffer, string]> = [
      ['lr', HTML, 'text/html; charset=utf-8'],
      ['mawb', PDF, 'application/pdf'],
      ['tax_invoice', PDF, 'application/pdf'],
      ['pod_photo', JPEG, 'image/jpeg'],
    ];
    for (const [kind, bytes, contentType] of cases) {
      it(`uploads a ${kind} against its parent LR and hands the same bytes back`, async () => {
        const r = await upload(meena.access_token, {
          house_record_id: lr983, kind, content_type: contentType,
          filename: `${kind}-scan`, document_number: `SCAN/${kind}`,
          bytes_base64: bytes.toString('base64'),
        });
        expect(r.status, `${kind} upload`).toBe(201);
        const { document } = await r.json();
        created.push(document.id);
        expect(document.kind).toBe(kind);
        expect(document.origin).toBe('uploaded');
        expect(document.byte_size).toBe(bytes.length);       // computed server side, never the caller's number
        expect(document.lr_number).toBe('BLIS/MAA/26/000983');

        const file = await get(meena.access_token, `/doc/documents/${document.id}/file`);
        expect(file.status).toBe(200);
        expect(Buffer.from(await file.arrayBuffer()).equals(bytes), `${kind} bytes round-trip`).toBe(true);

        // Read the COLUMNS back, not the response's echo of the request. The response said
        // filename: 'lr-scan' while the value was going into device_id, and eighteen tests passed.
        const row = await withDb(async (pg) => (await pg.query(
          `select source_filename, device_id, uploaded_by, byte_size, octet_length(bytes) as real_bytes
             from public.lr_documents where id=$1`, [document.id])).rows[0]);
        expect(row.source_filename, 'the filename is stored where migration 104 put it').toBe(`${kind}-scan`);
        expect(row.device_id, 'and device_id stays null — a desk upload has no handset').toBeNull();
        expect(row.uploaded_by, 'the uploader is recorded from auth.uid()').toBeTruthy();
        expect(Number(row.real_bytes), 'byte_size agrees with the bytes actually stored').toBe(Number(row.byte_size));
      });
    }

    it('lists every uploaded document against the LR, marked as uploaded', async () => {
      const list = await (await get(meena.access_token, `/doc/lr/${lr983}/documents`)).json();
      const mine = list.documents.filter((x: any) => created.includes(x.id));
      expect(mine.length).toBe(4);
      expect(mine.map((x: any) => x.kind).sort()).toEqual(['lr', 'mawb', 'pod_photo', 'tax_invoice']);
      expect(mine.every((x: any) => x.origin === 'uploaded')).toBe(true);
      // 103's shape constraint: an uploaded document claims no render version.
      expect(mine.every((x: any) => x.render_version === null)).toBe(true);
    });
  });

  /* ═══════════════ 2 · a second upload to the same slot ═══════════════ */

  it('a second upload of the same kind stands in front of the first, and the first is still retrievable', async () => {
    const first = await (await upload(meena.access_token, {
      house_record_id: lr983, kind: 'mawb', content_type: 'image/tiff',
      filename: 'mawb-v1', bytes_base64: TIFF.toString('base64'),
    })).json();
    created.push(first.document.id);

    const second = await (await upload(meena.access_token, {
      house_record_id: lr983, kind: 'mawb', content_type: 'application/pdf',
      filename: 'mawb-v2', bytes_base64: PDF.toString('base64'),
    })).json();
    created.push(second.document.id);

    expect(second.document.id).not.toBe(first.document.id);
    expect(second.document.supersedes).toBe(first.document.id);
    expect(second.document.upload_sequence).toBeGreaterThan(first.document.upload_sequence);

    // BOTH are still there and BOTH still serve their own bytes. That is the acceptance criterion
    // "version 2 with version 1 still retrievable", met with rows rather than a version column.
    const v1 = await get(meena.access_token, `/doc/documents/${first.document.id}/file`);
    expect(v1.status).toBe(200);
    expect(Buffer.from(await v1.arrayBuffer()).equals(TIFF)).toBe(true);
    const v2 = await get(meena.access_token, `/doc/documents/${second.document.id}/file`);
    expect(Buffer.from(await v2.arrayBuffer()).equals(PDF)).toBe(true);
  });

  /* ═══════════════ 3 · the ceiling and the allow-list, at the wire ═══════════════ */

  describe('what the store refuses', () => {
    const base = () => ({ house_record_id: lr983, kind: 'pod_photo', content_type: 'image/jpeg' });

    it('refuses a file over 20 MiB with 413, before it is stored', async () => {
      const big = Buffer.alloc(20 * 1024 * 1024 + 1, 0x41);
      const r = await upload(meena.access_token, { ...base(), bytes_base64: big.toString('base64') });
      expect(r.status).toBe(413);
      expect((await r.json()).error).toBe('DocumentTooLargeError');
      const n = await withDb(async (pg) => (await pg.query(
        `select count(*)::int as n from public.lr_documents where house_record_id=$1 and byte_size > 20971520`, [lr983])).rows[0].n);
      expect(n, 'and nothing that size is in the table').toBe(0);
    });

    it('refuses an oversized request from its content-length header alone, without reading the body', async () => {
      // Through a raw socket, because node's fetch recomputes content-length and would correct the
      // very header this asserts on. The claim is that the refusal happens BEFORE readBody spends
      // the memory it exists to protect, so it has to be provable without actually sending 40 MB.
      const net = await import('node:net');
      const u = new URL(BASE!);
      const body = JSON.stringify({ house_record_id: lr983, kind: 'pod_photo', content_type: 'image/jpeg', bytes_base64: JPEG.toString('base64') });
      const raw = await new Promise<string>((resolve) => {
        const s = net.connect(Number(u.port), u.hostname, () => {
          s.write(`POST /doc/upload HTTP/1.1\r\nHost: ${u.host}\r\nx-contract-version: 2\r\n`
            + `authorization: Bearer ${meena.access_token}\r\ncontent-type: application/json\r\n`
            + `content-length: ${40 * 1024 * 1024}\r\n\r\n${body}`);
        });
        let acc = '';
        s.on('data', (c: Buffer) => { acc += c.toString(); if (acc.includes('\r\n\r\n')) { s.destroy(); resolve(acc); } });
        s.on('error', () => resolve(acc));
        setTimeout(() => { s.destroy(); resolve(acc); }, 5000);
      });
      expect(raw.split('\r\n')[0], 'the server answers 413 from the header alone').toContain('413');
      expect(raw).toContain('DocumentTooLargeError');
    });

    it('refuses a content type that is not on the allow-list with 415', async () => {
      const r = await upload(meena.access_token, {
        ...base(), content_type: 'application/x-msdownload', bytes_base64: Buffer.from([0x4d, 0x5a]).toString('base64'),
      });
      expect(r.status).toBe(415);
      expect((await r.json()).error).toBe('UnsupportedContentTypeError');
    });

    it('accepts IMAGE/JPEG, because case and parameters are normalised', async () => {
      const r = await upload(meena.access_token, { ...base(), content_type: 'IMAGE/JPEG', bytes_base64: JPEG.toString('base64') });
      expect(r.status).toBe(201);
      created.push((await r.json()).document.id);
    });

    it('refuses a kind that is not one of the four, and a credit note in particular', async () => {
      for (const kind of ['credit_note', 'signature', 'other', 'invoice']) {
        const r = await upload(meena.access_token, { ...base(), kind, bytes_base64: JPEG.toString('base64') });
        expect(r.status, `kind ${kind}`).toBe(422);
        expect((await r.json()).error).toBe('UnsupportedUploadKindError');
      }
    });

    it('refuses an empty file and a payload that is not base64', async () => {
      expect((await upload(meena.access_token, { ...base(), bytes_base64: '' })).status).toBe(422);
      const bad = await upload(meena.access_token, { ...base(), bytes_base64: 'not base 64 at all!!' });
      expect(bad.status).toBe(422);
      expect((await bad.json()).error).toBe('InvalidBase64Error');
    });
  });

  /* ═══════════════ 4 · AT-SVC-013 at the API · who may, and who may not ═══════════════ */

  describe('the permission, and the parent', () => {
    it('refuses a seat that does not hold documents.generate with 403 — including the delivery team, who hold documents.view', async () => {
      for (const seat of [['ravi', ravi], ['suresh', suresh]] as const) {
        const r = await upload(seat[1].access_token, {
          house_record_id: lr983, kind: 'pod_photo', content_type: 'image/jpeg', bytes_base64: JPEG.toString('base64'),
        });
        expect(r.status, `${seat[0]} upload`).toBe(403);
        expect((await r.json()).error).toBe('PermissionDeniedError');
      }
    });

    it('files a pod_photo for exactly the seats that hold shipments.deliver or documents.generate, at the database with no route in between (dom130, TRZ-203)', async () => {
      // The route refuses a seat without documents.generate before it reads anything (above). This asks Postgres the same question directly, as role authenticated,
      // for the seeded seats on this tenant's LR: three that hold neither permission, one that holds shipments.deliver only (the handset's door), two that hold
      // documents.generate only (the desk's door) and one that holds both. Each statement runs in a transaction that is rolled back, so nothing is kept.
      const filed = (username: string, kind: string) => withDb(async (pg) => {
        const u = (await pg.query(`select user_id from public.field_personas where demo_username=$1`, [username])).rows[0].user_id;
        await pg.query('begin');
        try {
          await pg.query(`select set_config('request.jwt.claims', json_build_object('sub',$1::text,'role','authenticated','aal','aal1')::text, true)`, [u]);
          await pg.query('set local role authenticated');
          await pg.query(
            `insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
             values ($1, $2, $3, extensions.uuid_generate_v4(), 4, decode('ffd8ffd9', 'hex'))`, [teamId, lr983, kind]);
          return 'admitted';
        } catch (e: any) {
          return String(e?.code ?? e);
        } finally {
          await pg.query('rollback');
        }
      });
      const seats: Array<[string, string, 'admitted' | '42501']> = [
        ['ravi', 'lsp_driver', '42501'], ['anita', 'lsp_airport_staff', '42501'], ['deepa', 'lsp_management', '42501'],
        ['suresh', 'lsp_delivery_staff', 'admitted'],
        ['meena', 'lsp_billing_specialist', 'admitted'], ['raghav', 'lsp_accounts', 'admitted'],
        ['priya', 'lsp_operations_manager', 'admitted'],
      ];
      for (const [username, role, want] of seats) {
        expect(await filed(username, 'pod_photo'), `${username} (${role}) filing a pod_photo`).toBe(want);
        // the control: the same seat, the same statement, a kind the gate does not name
        expect(await filed(username, 'lr'), `${username} (${role}) filing a document of kind lr is unchanged`).toBe('admitted');
      }
    });

    it('answers 404 for another carrier\'s LR and for an id that is not an LR — the same answer, so neither is a probe', async () => {
      const other = await upload(meena.access_token, {
        house_record_id: lrOther, kind: 'pod_photo', content_type: 'image/jpeg', bytes_base64: JPEG.toString('base64'),
      });
      expect(other.status).toBe(404);
      const nothing = await upload(meena.access_token, {
        house_record_id: '00000000-0000-4000-8000-000000000000', kind: 'pod_photo',
        content_type: 'image/jpeg', bytes_base64: JPEG.toString('base64'),
      });
      expect(nothing.status).toBe(404);
      // Same status and same error NAME for "exists but is not yours" and "does not exist at all",
      // which is what stops the route being a directory of other carriers' LR ids. The message
      // echoes the id the caller themselves sent, which tells them nothing they did not already have.
      expect((await other.json()).error).toBe('LrNotVisibleError');
      expect((await nothing.json()).error).toBe('LrNotVisibleError');
    });

    it('the rival carrier cannot fetch our uploaded document by its exact id', async () => {
      const mine = created[0]!;
      expect((await get(otherOps.access_token, `/doc/documents/${mine}/file`)).status).toBe(404);
      expect((await get(otherOps.access_token, `/doc/lr/${lr983}/documents`)).status).toBe(200);
      const list = await (await get(otherOps.access_token, `/doc/lr/${lr983}/documents`)).json();
      expect(list.count, 'and gets an empty list rather than an error, because the LR is not theirs either').toBe(0);
    });

    it('a document whose PARENT belongs to another carrier is refused by id, even though its account_id is ours', async () => {
      // The id-guessing attack, planted directly in the table as the harness owner, exactly as
      // migrations/tests/doc_access_inheritance.test.sql IN-02 does it at the RLS layer.
      const planted = await withDb(async (pg) => (await pg.query(
        `insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
         values ($1, $2, 'other', extensions.uuid_generate_v4(), 'application/pdf', 9, '\\x255044462d312e3478'::bytea, 'uploaded')
         returning id`, [teamId, lrOther])).rows[0].id);
      created.push(planted);

      const exists = await withDb(async (pg) => (await pg.query(
        `select count(*)::int as n from public.lr_documents where id=$1`, [planted])).rows[0].n);
      expect(exists, 'the row is really there — the 404 below is a refusal, not an absence').toBe(1);

      expect((await get(priya.access_token, `/doc/documents/${planted}/file`)).status).toBe(404);
      expect((await get(meena.access_token, `/doc/documents/${planted}/file`)).status).toBe(404);
    });

    it('a driver cannot fetch the tax invoice document by its exact id, while the ops desk can', async () => {
      const invoiceDoc = await withDb(async (pg) => (await pg.query(
        `select id, byte_size from public.lr_documents
          where account_id=$1 and kind='tax_invoice' and origin='generated' order by generated_at desc limit 1`, [teamId])).rows[0]);
      expect(invoiceDoc, 'a generated tax invoice exists to be refused (step 8d generates one)').toBeTruthy();

      const denied = await get(ravi.access_token, `/doc/documents/${invoiceDoc.id}/file`);
      expect(denied.status, 'the driver is refused the printed invoice by id').toBe(404);

      const allowed = await get(priya.access_token, `/doc/documents/${invoiceDoc.id}/file`);
      expect(allowed.status, 'while the operations desk, which holds costs.view, gets it').toBe(200);
      expect(Number(allowed.headers.get('content-length'))).toBe(Number(invoiceDoc.byte_size));

      // ...and the same answer from Postgres, asked as the same two users. The API and RLS agree.
      const [asRavi, asPriya] = await withDb(async (pg) => {
        const seat = async (username: string) => {
          const u = (await pg.query(`select user_id from public.field_personas where demo_username=$1`, [username])).rows[0].user_id;
          await pg.query(`select set_config('request.jwt.claims', json_build_object('sub',$1::text,'role','authenticated','aal','aal1')::text, false)`, [u]);
          await pg.query(`set role authenticated`);
          const n = (await pg.query(`select count(*)::int as n from public.lr_documents where id=$1`, [invoiceDoc.id])).rows[0].n;
          await pg.query(`reset role`);
          return n;
        };
        return [await seat('ravi'), await seat('priya')];
      });
      expect(asRavi, 'RLS refuses the driver too — no path where the API allows what RLS denies, or the reverse').toBe(0);
      expect(asPriya).toBe(1);
    });
  });

  /* ═══════════════ 5 · the customer's door is untouched ═══════════════ */

  it('an uploaded lorry receipt reaches the customer through the portal, and only through it', async () => {
    // 000983 is billed to DEMO-C2, which has no portal login, so the projection assertion is made
    // where the portal actually is: on a portal customer's own shipment. The upload goes to THAT
    // LR's kind slot and is removed again in afterAll.
    const target = await withDb(async (pg) => (await pg.query(
      `select ps.source_house_record_id as lr, ps.id as ps_id
         from public.portal_shipments ps
        where ps.lsp_account_id = $1 and ps.source_house_record_id is not null
        order by ps.lr_number limit 1`, [teamId])).rows[0]);
    expect(target, 'a portal shipment exists to prove this on').toBeTruthy();

    const before = await withDb(async (pg) => (await pg.query(
      `select available, content_type from public.portal_documents where portal_shipment_id=$1 and kind='lr'`, [target.ps_id])).rows[0]);

    const r = await upload(meena.access_token, {
      house_record_id: target.lr, kind: 'lr', content_type: 'application/pdf',
      filename: 'signed-lr', bytes_base64: PDF.toString('base64'),
    });
    expect(r.status).toBe(201);
    created.push((await r.json()).document.id);

    const after = await withDb(async (pg) => {
      // refresh_portal_projection refuses a caller who is neither the customer nor LSP staff, so the
      // refresh runs as `priya` — which is also what a portal page load does when an operator opens
      // the customer's view. A connection with no auth.uid() is nobody, and it is told so.
      const priyaId = (await pg.query(`select user_id from public.field_personas where demo_username='priya'`)).rows[0].user_id;
      await pg.query(`select set_config('request.jwt.claims', json_build_object('sub',$1::text,'role','authenticated','aal','aal1')::text, false)`, [priyaId]);
      await pg.query(`select public.refresh_portal_projection(cr.id) from public.customer_relationships cr
                       where cr.id = (select customer_relationship_id from public.portal_shipments where id=$1)`, [target.ps_id]);
      return (await pg.query(
        `select available, content_type, byte_size from public.portal_documents where portal_shipment_id=$1 and kind='lr'`,
        [target.ps_id])).rows[0];
    });
    expect(after.available, 'the customer is offered the document').toBe(true);
    expect(after.content_type, 'and it is the UPLOADED scan, which outranks a generated record (migration 037)').toBe('application/pdf');
    expect(Number(after.byte_size)).toBe(PDF.length);
    expect(before, 'and there was a projection row before, so this is a change and not a creation').toBeTruthy();
  });
});
