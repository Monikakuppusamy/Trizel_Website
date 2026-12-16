import { vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@kit/supabase/database';

export function createMockSupabaseClient(): SupabaseClient<Database> {
  const mockSelect = vi.fn().mockReturnThis();
  const mockInsert = vi.fn().mockReturnThis();
  const mockUpdate = vi.fn().mockReturnThis();
  const mockDelete = vi.fn().mockReturnThis();
  const mockUpsert = vi.fn().mockReturnThis();
  const mockEq = vi.fn().mockReturnThis();
  const mockNeq = vi.fn().mockReturnThis();
  const mockGt = vi.fn().mockReturnThis();
  const mockGte = vi.fn().mockReturnThis();
  const mockLt = vi.fn().mockReturnThis();
  const mockLte = vi.fn().mockReturnThis();
  const mockLike = vi.fn().mockReturnThis();
  const mockIlike = vi.fn().mockReturnThis();
  const mockIn = vi.fn().mockReturnThis();
  const mockContains = vi.fn().mockReturnThis();
  const mockContainedBy = vi.fn().mockReturnThis();
  const mockRange = vi.fn().mockReturnThis();
  const mockSingle = vi.fn().mockReturnValue({ data: null, error: null });
  const mockMaybeSingle = vi.fn().mockReturnValue({ data: null, error: null });
  const mockLimit = vi.fn().mockReturnThis();
  const mockOrder = vi.fn().mockReturnThis();
  const mockCount = vi.fn().mockReturnThis();

  const mockFrom = vi.fn().mockReturnValue({
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
    delete: mockDelete,
    upsert: mockUpsert,
    eq: mockEq,
    neq: mockNeq,
    gt: mockGt,
    gte: mockGte,
    lt: mockLt,
    lte: mockLte,
    like: mockLike,
    ilike: mockIlike,
    in: mockIn,
    contains: mockContains,
    containedBy: mockContainedBy,
    range: mockRange,
    single: mockSingle,
    maybeSingle: mockMaybeSingle,
    limit: mockLimit,
    order: mockOrder,
    count: mockCount,
  });

  const mockRpc = vi.fn().mockResolvedValue({ data: null, error: null });

  const mockAuth = {
    getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
    getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    signInWithPassword: vi.fn().mockResolvedValue({ data: null, error: null }),
    signInWithOtp: vi.fn().mockResolvedValue({ data: null, error: null }),
    signInWithOAuth: vi.fn().mockResolvedValue({ data: null, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    signUp: vi.fn().mockResolvedValue({ data: null, error: null }),
    updateUser: vi.fn().mockResolvedValue({ data: null, error: null }),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ data: null, error: null }),
    onAuthStateChange: vi.fn(),
  };

  const mockStorage = {
    from: vi.fn().mockReturnValue({
      upload: vi.fn().mockResolvedValue({ data: null, error: null }),
      download: vi.fn().mockResolvedValue({ data: null, error: null }),
      remove: vi.fn().mockResolvedValue({ data: null, error: null }),
      createSignedUrl: vi.fn().mockResolvedValue({ data: null, error: null }),
      getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: '' } }),
      list: vi.fn().mockResolvedValue({ data: [], error: null }),
    }),
  };

  return {
    from: mockFrom,
    rpc: mockRpc,
    auth: mockAuth,
    storage: mockStorage,
    channel: vi.fn(),
    removeChannel: vi.fn(),
    getChannels: vi.fn().mockReturnValue([]),
    removeAllChannels: vi.fn(),
  } as unknown as SupabaseClient<Database>;
}

export function createMockSupabaseQuery(data: any = null, error: any = null) {
  return {
    data,
    error,
    count: null,
    status: error ? 500 : 200,
    statusText: error ? 'Error' : 'OK',
  };
}