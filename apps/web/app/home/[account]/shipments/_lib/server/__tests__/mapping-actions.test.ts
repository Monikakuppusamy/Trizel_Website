/**
 * Phase 46 Plan 03 (POOPT-MAP-03..05) — vitest coverage for mapping-actions.ts.
 *
 * Mirrors the mock harness from upload-actions.po-optional.test.ts (canonical
 * per CONTEXT D-22 / RESEARCH callout #5). Three cases:
 *
 *   1. Happy path — rpc returns { error: null } → action returns { success: true }
 *      and both revalidatePath calls fire with literal '[account]' bracket form.
 *   2. RPC error path — rpc returns a permission error → action throws and
 *      revalidatePath is NOT called.
 *   3. Schema rejection — ResolvePoMappingSchema rejects non-UUID input
 *      directly (decoupled from enhanceAction internals for test stability).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

// --- mock server-only and next/cache early --------------------------------
vi.mock('server-only', () => ({}));

const { revalidatePathMock } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}));

// --- mock @kit/next/actions to bypass auth/schema -------------------------
const FAKE_USER = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'admin@example.com',
} as { id: string; email: string };

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: unknown, user: typeof FAKE_USER) => unknown) => {
    return async (data: unknown) => fn(data, FAKE_USER);
  },
}));

// --- mock @kit/shared/logger ----------------------------------------------
vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

// --- mock @kit/supabase/server-client -------------------------------------
const { rpcMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: rpcMock,
  }),
}));

// --- module under test (imported AFTER mocks) -----------------------------
import { ResolvePoMappingSchema } from '../../schemas/mapping.schema';
import { resolvePoMapping } from '../mapping-actions';

const ACCOUNT_ID = '11111111-1111-1111-1111-111111111111';
const SHIPMENT_ID = '22222222-2222-2222-2222-222222222222';
const PURCHASE_ORDER_ID = '33333333-3333-3333-3333-333333333333';

describe('resolvePoMapping', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    revalidatePathMock.mockReset();
  });

  it('happy path: calls rpc with mapped args, returns { success: true }, and revalidates both paths with literal-bracket form', async () => {
    rpcMock.mockResolvedValue({ error: null });

    const result = await resolvePoMapping({
      accountId: ACCOUNT_ID,
      shipmentId: SHIPMENT_ID,
      purchaseOrderId: PURCHASE_ORDER_ID,
    });

    expect(result).toEqual({ success: true });

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith('resolve_po_mapping', {
      p_account_id: ACCOUNT_ID,
      p_shipment_id: SHIPMENT_ID,
      p_purchase_order_id: PURCHASE_ORDER_ID,
    });

    expect(revalidatePathMock).toHaveBeenCalledTimes(2);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      '/home/[account]/shipments/unmatched-pos',
      'page',
    );
    expect(revalidatePathMock).toHaveBeenCalledWith(
      '/home/[account]/shipments',
      'page',
    );
  });

  it('rpc error path: throws and does NOT call revalidatePath', async () => {
    const permissionError = new Error(
      'Access denied: shipments.manage required',
    );
    rpcMock.mockResolvedValue({ error: permissionError });

    await expect(
      resolvePoMapping({
        accountId: ACCOUNT_ID,
        shipmentId: SHIPMENT_ID,
        purchaseOrderId: PURCHASE_ORDER_ID,
      }),
    ).rejects.toThrow('Access denied: shipments.manage required');

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it('schema rejection: ResolvePoMappingSchema rejects non-UUID input', () => {
    const result = ResolvePoMappingSchema.safeParse({
      accountId: 'not-a-uuid',
      shipmentId: 'also-not-a-uuid',
      purchaseOrderId: 'still-not-a-uuid',
    });

    expect(result.success).toBe(false);

    // Sanity: ensure a fully-valid payload would parse, so we know the
    // rejection above is specifically about the UUID format and not a
    // schema-shape mismatch.
    const ok = ResolvePoMappingSchema.safeParse({
      accountId: ACCOUNT_ID,
      shipmentId: SHIPMENT_ID,
      purchaseOrderId: PURCHASE_ORDER_ID,
    });
    expect(ok.success).toBe(true);
  });
});
