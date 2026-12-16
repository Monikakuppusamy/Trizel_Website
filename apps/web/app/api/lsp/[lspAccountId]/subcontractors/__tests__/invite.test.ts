import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
// Import the route handler once it's created
const POST = vi.fn();
import { createMockSupabaseClient } from '../../../../../../test/utils/supabase-mock';

// Mock the middleware client
vi.mock('@kit/supabase/middleware-client', () => ({
  createMiddlewareClient: vi.fn(() => createMockSupabaseClient()),
}));

// Mock the server admin client
vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => createMockSupabaseClient()),
}));

// Mock enhanceRouteHandler
vi.mock('@kit/next/routes', () => ({
  enhanceRouteHandler: (handler: any) => handler,
}));

describe('POST /api/lsp/[lspAccountId]/subcontractors/invite', () => {
  let mockSupabase: ReturnType<typeof createMockSupabaseClient>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase = createMockSupabaseClient();
  });

  it('should create a new subcontractor invitation', async () => {
    const mockInvitation = {
      id: 'test-invitation-id',
      invite_token: 'test-token',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };

    // Mock successful insertion
    mockSupabase.from = vi.fn().mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: mockInvitation,
            error: null,
          }),
        }),
      }),
    });

    const request = new NextRequest('http://localhost:3000/api/lsp/test-lsp-id/subcontractors/invite', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: 'subcontractor@example.com',
        companyName: 'Test Subcontractor Co',
        markupPercentage: 20,
        markupType: 'percentage',
        personalMessage: 'Welcome to our network!',
      }),
    });

    const params = { lspAccountId: 'test-lsp-id' };
    const response = await POST({ body: request.body, user: { id: 'test-user' }, request }, { params });
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data).toEqual(mockInvitation);
  });

  it('should validate required fields', async () => {
    const request = new NextRequest('http://localhost:3000/api/lsp/test-lsp-id/subcontractors/invite', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: 'invalid-email',
        companyName: '',
        markupPercentage: -5,
        markupType: 'percentage',
      }),
    });

    const params = { lspAccountId: 'test-lsp-id' };
    const response = await POST({ body: request.body, user: { id: 'test-user' }, request }, { params });

    expect(response.status).toBe(400);
  });

  it('should handle database errors', async () => {
    mockSupabase.from = vi.fn().mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: null,
            error: { message: 'Database error' },
          }),
        }),
      }),
    });

    const request = new NextRequest('http://localhost:3000/api/lsp/test-lsp-id/subcontractors/invite', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: 'subcontractor@example.com',
        companyName: 'Test Subcontractor Co',
        markupPercentage: 20,
        markupType: 'percentage',
      }),
    });

    const params = { lspAccountId: 'test-lsp-id' };
    const response = await POST({ body: request.body, user: { id: 'test-user' }, request }, { params });
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
  });

  it('should prevent duplicate invitations', async () => {
    // First, mock checking for existing invitation
    mockSupabase.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: 'existing-invitation' },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });

    const request = new NextRequest('http://localhost:3000/api/lsp/test-lsp-id/subcontractors/invite', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: 'existing@example.com',
        companyName: 'Existing Company',
        markupPercentage: 15,
        markupType: 'percentage',
      }),
    });

    const params = { lspAccountId: 'test-lsp-id' };
    const response = await POST({ body: request.body, user: { id: 'test-user' }, request }, { params });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.message).toContain('already exists');
  });
});