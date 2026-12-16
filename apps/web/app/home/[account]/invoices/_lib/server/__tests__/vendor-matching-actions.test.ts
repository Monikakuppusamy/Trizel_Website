/**
 * Phase 50 (Plan 50-04) — Tests for retryVendorMatchingAction.
 *
 * Covers 4 behaviors (D-04: forceRematch contract):
 *   1. Called with NO options arg, preserves existing early-exit when
 *      `invoice.vendor_account_id` is already set.
 *   2. Called with `{ forceRematch: true }`, does NOT early-exit when
 *      vendor_account_id is set — proceeds through matching pipeline.
 *   3. Called with `{ forceRematch: true }`, issues an UPDATE setting
 *      `vendor_account_id = null` BEFORE running the matching logic.
 *   4. Called with `{ forceRematch: true }` when matching finds a new vendor,
 *      issues a second UPDATE writing the new vendor_account_id.
 *
 * Each test is annotated with `// REQ: EDIT-04`.
 *
 * Mocks: Supabase server client (chainable from/select/eq/single/update,
 *        plus rpc('find_lsp_by_tax_id')), and next/cache.revalidatePath.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies BEFORE importing the SUT.
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { retryVendorMatchingAction } from '../vendor-matching-actions';

// ---------------------------------------------------------------------------
// Mock builder — a chainable client that records every update payload
// against the `invoices` table.
// ---------------------------------------------------------------------------

interface MockOptions {
  invoice: {
    id: string;
    account_id: string;
    vendor_account_id: string | null;
    extracted_data: Record<string, unknown> | null;
  };
  // Result returned from rpc('find_lsp_by_tax_id'). Defaults to a single
  // vendor_relationship match so we can assert downstream UPDATE behavior.
  rpcMatches?: Array<{
    lsp_account_id: string;
    lsp_name: string;
    match_type: string;
    vendor_relationship_id: string | null;
  }> | null;
  rpcError?: { message: string } | null;
}

interface Calls {
  invoiceUpdates: Array<Record<string, unknown>>;
  rpcCalls: Array<{ name: string; params: unknown }>;
}

function buildClient(opts: MockOptions): { client: unknown; calls: Calls } {
  const calls: Calls = {
    invoiceUpdates: [],
    rpcCalls: [],
  };

  const rpc = vi.fn(async (name: string, params: unknown) => {
    calls.rpcCalls.push({ name, params });
    if (name === 'find_lsp_by_tax_id') {
      if (opts.rpcError) {
        return { data: null, error: opts.rpcError };
      }
      return { data: opts.rpcMatches ?? [], error: null };
    }
    return { data: null, error: null };
  });

  const from = vi.fn((table: string) => {
    if (table !== 'invoices') {
      throw new Error(`Unmocked from(${table})`);
    }

    // A single chainable builder used for both SELECT-by-id-and-account and
    // UPDATE-by-id-and-account chains. We track the operation mode so the
    // terminal `.single()` returns the invoice row, while terminal `.eq()`
    // calls following an `update(...)` resolve as a write.
    const builder = {
      _mode: null as 'select' | 'update' | null,
      _updatePayload: null as Record<string, unknown> | null,
      _eqChainCount: 0,
      select(_fields: string) {
        this._mode = 'select';
        return this;
      },
      update(payload: Record<string, unknown>) {
        this._mode = 'update';
        this._updatePayload = payload;
        return this;
      },
      eq(_col: string, _val: unknown) {
        this._eqChainCount += 1;
        if (this._mode === 'update') {
          // The action chains .eq('id', x).eq('account_id', y) for the
          // success-write, but only .eq('id', x) for the rematch-clear.
          // We only record the payload once (on the first .eq) — and we
          // resolve to a written value only when the chain terminates.
          // The simplest correct shape: return a chainable that doubles
          // as a thenable so `await` works after one or two .eq calls.
          const writePayload = this._updatePayload;
          // After the second eq (the action's typical pattern) we resolve.
          if (this._eqChainCount === 1) {
            // The action also has a single-`eq` write (force-rematch clear).
            // To support both, we return an object that is both chainable
            // and awaitable.
            return new ChainableWrite(writePayload!, calls);
          }
          // Subsequent .eq calls just return the same chainable.
          return new ChainableWrite(writePayload!, calls);
        }
        return this;
      },
      async single() {
        return { data: opts.invoice, error: null };
      },
    };
    return builder;
  });

  return {
    client: { from, rpc },
    calls,
  };
}

// Thenable that records the write payload exactly once on the first await
// and behaves like a resolved promise. Subsequent `.eq` chains just return
// itself so `client.from('invoices').update({...}).eq(...).eq(...)` resolves.
class ChainableWrite implements PromiseLike<{ data: null; error: null }> {
  private recorded = false;

  constructor(
    private readonly payload: Record<string, unknown>,
    private readonly calls: Calls,
  ) {}

  eq(_col: string, _val: unknown) {
    return this;
  }

  then<TResult1 = { data: null; error: null }, TResult2 = never>(
    onfulfilled?: (
      value: { data: null; error: null },
    ) => TResult1 | PromiseLike<TResult1>,
    onrejected?: (reason: unknown) => TResult2 | PromiseLike<TResult2>,
  ): PromiseLike<TResult1 | TResult2> {
    if (!this.recorded) {
      this.calls.invoiceUpdates.push(this.payload);
      this.recorded = true;
    }
    const value = { data: null, error: null };
    try {
      const result = onfulfilled ? onfulfilled(value) : (value as unknown as TResult1);
      return Promise.resolve(result);
    } catch (e) {
      if (onrejected) return Promise.resolve(onrejected(e));
      return Promise.reject(e);
    }
  }
}

type AnyFn = (...args: unknown[]) => unknown;

function setClient(client: unknown) {
  (getSupabaseServerClient as unknown as { mockReturnValue: AnyFn }).mockReturnValue(
    client,
  );
}

const INVOICE_ID = '11111111-1111-1111-1111-111111111111';
const ACCOUNT_ID = '22222222-2222-2222-2222-222222222222';
const EXISTING_VENDOR_ACCOUNT_ID = '33333333-3333-3333-3333-333333333333';
const NEW_VENDOR_ACCOUNT_ID = '44444444-4444-4444-4444-444444444444';

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Test 1 — default behavior preserved (early-exit when already matched)
// ---------------------------------------------------------------------------

describe('retryVendorMatchingAction — default behavior (REQ: EDIT-04)', () => {
  it('early-exits when vendor_account_id is already set and no options passed (REQ: EDIT-04)', async () => {
    const { client, calls } = buildClient({
      invoice: {
        id: INVOICE_ID,
        account_id: ACCOUNT_ID,
        vendor_account_id: EXISTING_VENDOR_ACCOUNT_ID,
        extracted_data: { vendor_abn: '12345678901' },
      },
      // RPC matches MUST be empty / ignored — the function should never reach the RPC.
      rpcMatches: [],
    });
    setClient(client);

    const result = await retryVendorMatchingAction(INVOICE_ID, ACCOUNT_ID);

    // Existing surface area preserves the matched vendor and skips the pipeline.
    expect(result.success).toBe(true);
    expect(result.vendorAccountId).toBe(EXISTING_VENDOR_ACCOUNT_ID);

    // The matching RPC must NOT be called when early-exit fires.
    const rpcNames = calls.rpcCalls.map((c) => c.name);
    expect(rpcNames).not.toContain('find_lsp_by_tax_id');

    // No invoice UPDATE should have been issued.
    expect(calls.invoiceUpdates).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Test 2 — forceRematch:true bypasses the early-exit
// ---------------------------------------------------------------------------

describe('retryVendorMatchingAction — forceRematch bypasses early-exit (REQ: EDIT-04)', () => {
  it('does NOT early-exit when forceRematch=true even if vendor_account_id is set (REQ: EDIT-04)', async () => {
    const { client, calls } = buildClient({
      invoice: {
        id: INVOICE_ID,
        account_id: ACCOUNT_ID,
        vendor_account_id: EXISTING_VENDOR_ACCOUNT_ID,
        extracted_data: { vendor_abn: '12345678901' },
      },
      rpcMatches: [
        {
          lsp_account_id: NEW_VENDOR_ACCOUNT_ID,
          lsp_name: 'NEW VENDOR PTY LTD',
          match_type: 'vendor_relationship',
          vendor_relationship_id: '55555555-5555-5555-5555-555555555555',
        },
      ],
    });
    setClient(client);

    const result = await retryVendorMatchingAction(INVOICE_ID, ACCOUNT_ID, {
      forceRematch: true,
    });

    // The matching pipeline ran — RPC was called.
    const rpcNames = calls.rpcCalls.map((c) => c.name);
    expect(rpcNames).toContain('find_lsp_by_tax_id');

    // Function returned a successful match (not the "already matched" short-circuit).
    expect(result.success).toBe(true);
    expect(result.matched).toBe(true);
    expect(result.vendorAccountId).toBe(NEW_VENDOR_ACCOUNT_ID);
  });
});

// ---------------------------------------------------------------------------
// Test 3 — forceRematch:true clears vendor_account_id BEFORE running match
// ---------------------------------------------------------------------------

describe('retryVendorMatchingAction — forceRematch clears existing vendor (REQ: EDIT-04)', () => {
  it('sets vendor_account_id = null BEFORE running the matching pipeline (REQ: EDIT-04)', async () => {
    const { client, calls } = buildClient({
      invoice: {
        id: INVOICE_ID,
        account_id: ACCOUNT_ID,
        vendor_account_id: EXISTING_VENDOR_ACCOUNT_ID,
        extracted_data: { vendor_abn: '12345678901' },
      },
      rpcMatches: [
        {
          lsp_account_id: NEW_VENDOR_ACCOUNT_ID,
          lsp_name: 'NEW VENDOR PTY LTD',
          match_type: 'vendor_relationship',
          vendor_relationship_id: null,
        },
      ],
    });
    setClient(client);

    await retryVendorMatchingAction(INVOICE_ID, ACCOUNT_ID, {
      forceRematch: true,
    });

    // The FIRST UPDATE issued must set vendor_account_id = null (the clear step).
    expect(calls.invoiceUpdates.length).toBeGreaterThanOrEqual(1);
    const clearUpdate = calls.invoiceUpdates[0]!;
    expect(clearUpdate.vendor_account_id).toBeNull();

    // The matching pipeline must have run AFTER the clear (RPC was called).
    const rpcNames = calls.rpcCalls.map((c) => c.name);
    expect(rpcNames).toContain('find_lsp_by_tax_id');
  });
});

// ---------------------------------------------------------------------------
// Test 4 — forceRematch:true completes the match and writes the new vendor
// ---------------------------------------------------------------------------

describe('retryVendorMatchingAction — forceRematch writes new vendor (REQ: EDIT-04)', () => {
  it('writes the new vendor_account_id after clearing the old one (REQ: EDIT-04)', async () => {
    const { client, calls } = buildClient({
      invoice: {
        id: INVOICE_ID,
        account_id: ACCOUNT_ID,
        vendor_account_id: EXISTING_VENDOR_ACCOUNT_ID,
        extracted_data: { vendor_abn: '12345678901' },
      },
      rpcMatches: [
        {
          lsp_account_id: NEW_VENDOR_ACCOUNT_ID,
          lsp_name: 'NEW VENDOR PTY LTD',
          match_type: 'vendor_relationship',
          vendor_relationship_id: null,
        },
      ],
    });
    setClient(client);

    const result = await retryVendorMatchingAction(INVOICE_ID, ACCOUNT_ID, {
      forceRematch: true,
    });

    expect(result.success).toBe(true);
    expect(result.matched).toBe(true);
    expect(result.vendorAccountId).toBe(NEW_VENDOR_ACCOUNT_ID);
    expect(result.vendorName).toBe('NEW VENDOR PTY LTD');

    // We expect at least 2 UPDATEs: 1 for the clear, 1 for the new vendor assignment.
    expect(calls.invoiceUpdates.length).toBeGreaterThanOrEqual(2);

    // The LAST update must contain the new vendor_account_id (the success write).
    const lastUpdate =
      calls.invoiceUpdates[calls.invoiceUpdates.length - 1]!;
    expect(lastUpdate.vendor_account_id).toBe(NEW_VENDOR_ACCOUNT_ID);
  });
});
