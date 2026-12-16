/**
 * Phase 40 Nyquist coverage — parsePoUploadAction discriminated-union mapping.
 *
 * Because the action is wrapped with enhanceAction (auth: true), we mock
 * @kit/next/actions to return a simple passthrough that calls the inner handler
 * directly. This lets us unit-test the mapping logic in isolation.
 *
 * Covers: UPLD-07 (success+empty union), invalid_xlsx, empty_workbook, forbidden.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// --- mock server-only and next/navigation early ---------------------------
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
}));

// --- mock @kit/next/actions to bypass auth/schema ---------------------------
// enhanceAction wraps the inner fn with auth + Zod. For unit tests we want to
// call the inner handler directly. The mock strips the wrapper and returns a
// function that calls fn(data, fakeUser).
const FAKE_USER = { id: 'user-test-uuid', email: 'test@example.com' } as any;

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: any, user: any) => any, _config: any) => {
    // Return a plain async function that bypasses auth and schema validation
    return async (data: any) => fn(data, FAKE_USER);
  },
}));

// --- mock @kit/shared/logger -----------------------------------------------
vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

// --- mock @kit/supabase/server-client --------------------------------------
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    rpc: vi.fn(),
  })),
}));

// --- mock the Phase 39 parser -----------------------------------------------
vi.mock('../po-upload-actions', async () => {
  const actual = await vi.importActual('../po-upload-actions') as any;
  return {
    ...actual,
    parsePoUpload: vi.fn(),
  };
});

import { parsePoUploadAction } from '../po-upload-page-actions';
import { parsePoUpload } from '../po-upload-actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// Helper to build a minimal ParsedPo fixture
function makeParsedPo(po_number: string, errorCount = 0) {
  return {
    po_number,
    header: { store_name: 'Test Store', order_date: '2026-01-01' },
    line_items: [{ po_number, item_no: 'ITEM-1', description: 'Widget', qty: 1, unit_price: 10 } as any],
    errors: Array.from({ length: errorCount }, (_, i) => ({
      rowNumber: i + 5,
      field: 'description',
      message: 'Missing Description',
    })),
    warnings: [],
  };
}

// Helper to set up the Supabase RPC mock response
function mockPermission(allowed: boolean, error: any = null) {
  const mockRpc = vi.fn().mockResolvedValue({ data: allowed, error });
  (getSupabaseServerClient as any).mockReturnValue({ rpc: mockRpc });
  return mockRpc;
}

// jsdom's File does not implement arrayBuffer(). Build a minimal mock that does.
function makeMockFile(content = 'fake xlsx content'): File {
  const buf = Buffer.from(content);
  const file = new File([buf], 'test.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  // Polyfill arrayBuffer() for jsdom environment
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    });
  }
  return file;
}

const VALID_INPUT = {
  accountId: '11111111-1111-1111-1111-111111111111',
  file: makeMockFile(),
};

describe('parsePoUploadAction — discriminated-union mapping (UPLD-07)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns { success: true, pos: [ParsedPo, ...] } when parser succeeds with data rows', async () => {
    mockPermission(true);
    const fakePOs = [makeParsedPo('PO-001'), makeParsedPo('PO-002')];
    (parsePoUpload as any).mockResolvedValue(fakePOs);

    const result = await parsePoUploadAction(VALID_INPUT);

    expect(result).toEqual({ success: true, pos: fakePOs });
  });

  it('UPLD-07: returns { success: true, pos: [] } when parser returns empty array (zero data rows)', async () => {
    mockPermission(true);
    (parsePoUpload as any).mockResolvedValue([]);

    const result = await parsePoUploadAction(VALID_INPUT);

    // Empty array means the workbook had no data rows — NOT an error code.
    // This drives the No-POs-found UI branch per Phase 40 D-11.
    expect(result).toEqual({ success: true, pos: [] });
  });

  it('returns { success: false, error: "invalid_xlsx" } when parser throws "Invalid XLSX file"', async () => {
    mockPermission(true);
    (parsePoUpload as any).mockRejectedValue(new Error('Invalid XLSX file'));

    const result = await parsePoUploadAction(VALID_INPUT);

    expect(result).toEqual({ success: false, error: 'invalid_xlsx' });
  });

  it('returns { success: false, error: "empty_workbook" } when parser throws "Workbook has no sheets"', async () => {
    mockPermission(true);
    (parsePoUpload as any).mockRejectedValue(new Error('Workbook has no sheets'));

    const result = await parsePoUploadAction(VALID_INPUT);

    expect(result).toEqual({ success: false, error: 'empty_workbook' });
  });

  it('returns { success: false, error: "invalid_xlsx" } for any other unexpected parser throw', async () => {
    mockPermission(true);
    (parsePoUpload as any).mockRejectedValue(new Error('Unexpected parsing failure'));

    const result = await parsePoUploadAction(VALID_INPUT);

    // Default branch maps unknown errors to invalid_xlsx
    expect(result).toEqual({ success: false, error: 'invalid_xlsx' });
  });

  it('returns { success: false, error: "forbidden" } when has_permission returns false', async () => {
    mockPermission(false);

    const result = await parsePoUploadAction(VALID_INPUT);

    expect(result).toEqual({ success: false, error: 'forbidden' });
  });

  it('returns { success: false, error: "forbidden" } when has_permission RPC errors', async () => {
    mockPermission(false, { message: 'RPC failure', code: '42P01' });

    const result = await parsePoUploadAction(VALID_INPUT);

    expect(result).toEqual({ success: false, error: 'forbidden' });
  });
});
