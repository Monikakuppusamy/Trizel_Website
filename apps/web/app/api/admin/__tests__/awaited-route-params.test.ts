/**
 * TRZ-358 · the admin endpoints read the route id by awaiting it.
 *
 * In Next.js 16 a route handler's `params` is a Promise. These seven files read `params.id` straight off it, which is
 * `undefined`, so every query ran with no id: a lookup found nothing and an update matched nothing. Each case here calls
 * the handler the way Next.js 16 does, with `params` as a Promise of a real id, and checks it reaches the right record.
 * (The two application status routes were among the seven; TRZ-528 removed them with the older review screen.)
 */
import { NextRequest } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as download } from '../documents/[id]/download/route';
import { GET as preview } from '../documents/[id]/preview/route';
import { PATCH as documentStatus } from '../documents/[id]/status/route';
import { GET as documentUrl } from '../documents/[id]/url/route';
import { DELETE as deleteIncoterm, PUT as updateIncoterm } from '../incoterms/[id]/route';

const ID = '7d1f3c2a-0000-4000-8000-000000000358';

const { idFilters, rows } = vi.hoisted(() => ({
  idFilters: [] as { table: string; id: unknown }[],
  rows: {} as Record<string, Record<string, Record<string, unknown>>>,
}));

vi.mock('@kit/admin', () => ({ isSuperAdmin: async () => true }));
vi.mock('~/lib/server/require-super-admin', () => ({ requireSuperAdmin: async () => undefined }));
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'super-admin' } } }) } }),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({
    from(table: string) {
      let id: unknown;
      const found = () =>
        typeof id === 'string' && rows[table]?.[id]
          ? { data: rows[table]![id], error: null }
          : { data: null, error: { message: `no ${table} row with id ${String(id)}` } };
      const builder: Record<string, unknown> = {
        select: () => builder,
        update: () => builder,
        delete: () => builder,
        eq: (column: string, value: unknown) => {
          if (column === 'id') { id = value; idFilters.push({ table, id: value }); }
          return builder;
        },
        single: async () => found(),
        then: (resolve: (value: { error: null }) => unknown) => Promise.resolve({ error: null }).then(resolve),
      };
      return builder;
    },
    storage: {
      from: () => ({
        download: async () => ({ data: { arrayBuffer: async () => new TextEncoder().encode('%PDF-1.4').buffer }, error: null }),
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://storage.test/${path}` }, error: null }),
      }),
    },
  }),
}));

const params = () => ({ params: Promise.resolve({ id: ID }) });
const json = (body: unknown) =>
  new NextRequest('http://localhost/api/admin', { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const get = () => new NextRequest('http://localhost/api/admin');

beforeEach(() => {
  idFilters.length = 0;
  rows.account_documents = { [ID]: { storage_path: 'acc/gst.pdf', file_name: 'gst.pdf', mime_type: 'application/pdf' } };
  rows.inco_terms = { [ID]: { id: ID, incoterm_code: 'FOB' } };
});

describe('admin endpoints read the awaited route id', () => {
  it('documents/[id]/download returns that document', async () => {
    const response = await download(get(), params() as never);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="gst.pdf"');
  });

  it('documents/[id]/preview returns that document inline', async () => {
    const response = await preview(get(), params() as never);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe('inline; filename="gst.pdf"');
  });

  it('documents/[id]/status updates that document', async () => {
    const response = await documentStatus(json({ status: 'verified' }), params() as never);

    expect(response.status).toBe(200);
    expect(idFilters).toEqual([{ table: 'account_documents', id: ID }]);
  });

  it('documents/[id]/url signs that document', async () => {
    const response = await documentUrl(get(), params() as never);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: 'https://storage.test/acc/gst.pdf', fileName: 'gst.pdf', mimeType: 'application/pdf' });
  });

  it('incoterms/[id] updates and deletes that incoterm', async () => {
    const updated = await updateIncoterm(json({ incoterm_code: 'FOB' }), params() as never);

    expect(updated.status).toBe(200);
    expect((await updated.json()).id).toBe(ID);

    const deleted = await deleteIncoterm(get(), params() as never);

    expect(deleted.status).toBe(200);
    expect(idFilters).toEqual([{ table: 'inco_terms', id: ID }, { table: 'inco_terms', id: ID }]);
  });
});
