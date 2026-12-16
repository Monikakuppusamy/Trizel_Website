import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RateCardImpactService } from '../_lib/server/rate-card-impact.service';

// Mock Supabase client
const mockClient = {
  from: vi.fn(),
};

describe('RateCardImpactService', () => {
  let service: RateCardImpactService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new RateCardImpactService(mockClient as any);
  });

  describe('getAffectedRateCards', () => {
    it('should return rate cards that use the template', async () => {
      const templateId = 'test-template-id';
      const mockRateCards = [
        {
          id: 'rc1',
          name: 'Rate Card 1',
          vendor_account_id: 'vendor1',
          charges: [
            { id: 'ch1', charge_template_id: templateId, original_template_id: null },
            { id: 'ch2', charge_template_id: templateId, original_template_id: null },
          ],
        },
        {
          id: 'rc2',
          name: 'Rate Card 2',
          vendor_account_id: 'vendor2',
          charges: [
            { id: 'ch3', charge_template_id: null, original_template_id: templateId },
          ],
        },
      ];

      const mockVendorAccounts = [
        { id: 'vendor1', name: 'Vendor 1' },
        { id: 'vendor2', name: 'Vendor 2' },
      ];

      // Mock rate cards query
      const mockSelect = vi.fn().mockReturnValue({
        or: vi.fn().mockResolvedValue({ data: mockRateCards, error: null }),
      });
      mockClient.from.mockImplementation((table: string) => {
        if (table === 'rate_cards') {
          return { select: mockSelect };
        }
        if (table === 'accounts') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: mockVendorAccounts, error: null }),
            }),
          };
        }
        return {};
      });

      const result = await service.getAffectedRateCards(templateId);

      expect(result.total).toBe(2);
      expect(result.rateCards).toHaveLength(2);
      expect(result.rateCards[0]).toMatchObject({
        id: 'rc1',
        name: 'Rate Card 1',
        linked_charges_count: 2,
        is_linked: true,
      });
    });

    it('should return empty result on error', async () => {
      mockClient.from.mockReturnValue({
        select: vi.fn().mockReturnValue({
          or: vi.fn().mockResolvedValue({ data: null, error: { message: 'Error' } }),
        }),
      });

      const result = await service.getAffectedRateCards('test-id');

      expect(result.total).toBe(0);
      expect(result.rateCards).toEqual([]);
    });

    it('should distinguish between linked and overridden charges', async () => {
      const templateId = 'test-template-id';
      const mockRateCards = [
        {
          id: 'rc1',
          name: 'Rate Card 1',
          vendor_account_id: null,
          charges: [
            // Linked to template
            { id: 'ch1', charge_template_id: templateId, original_template_id: null },
            // Overridden (was from template, now disconnected)
            { id: 'ch2', charge_template_id: null, original_template_id: templateId },
          ],
        },
      ];

      mockClient.from.mockImplementation((table: string) => {
        if (table === 'rate_cards') {
          return {
            select: vi.fn().mockReturnValue({
              or: vi.fn().mockResolvedValue({ data: mockRateCards, error: null }),
            }),
          };
        }
        if (table === 'accounts') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        return {};
      });

      const result = await service.getAffectedRateCards(templateId);

      expect(result.rateCards[0]).toMatchObject({
        linked_charges_count: 1,
        overridden_charges_count: 1,
        is_linked: true,
      });
    });
  });

  describe('notifyAffectedUsers', () => {
    it('should create notifications for affected users', async () => {
      const templateId = 'test-template-id';
      const mockTemplate = {
        lsp_account_id: 'lsp-account-id',
        lsp_account: {
          id: 'lsp-account-id',
          name: 'LSP Account',
          primary_owner_user_id: 'lsp-owner-id',
        },
      };

      const mockRateCards = [
        {
          id: 'rc1',
          name: 'Rate Card 1',
          vendor_account_id: 'vendor-account-id',
          charges: [
            { id: 'ch1', charge_template_id: templateId, original_template_id: null },
          ],
        },
      ];

      const mockVendorAccounts = [
        { id: 'vendor-account-id', name: 'Vendor', primary_owner_user_id: 'vendor-owner-id' },
      ];

      const mockInsert = vi.fn().mockResolvedValue({ error: null });

      mockClient.from.mockImplementation((table: string) => {
        if (table === 'charge_templates') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({ data: mockTemplate, error: null }),
              }),
            }),
          };
        }
        if (table === 'rate_cards') {
          return {
            select: vi.fn().mockReturnValue({
              or: vi.fn().mockResolvedValue({ data: mockRateCards, error: null }),
            }),
          };
        }
        if (table === 'accounts') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: mockVendorAccounts, error: null }),
            }),
          };
        }
        if (table === 'notifications') {
          return { insert: mockInsert };
        }
        return {};
      });

      await service.notifyAffectedUsers(templateId, 'Test Template', 'Added 1 charge', 1);

      expect(mockInsert).toHaveBeenCalled();
      const insertCall = mockInsert.mock.calls[0]?.[0];
      expect(insertCall).toHaveLength(2); // LSP owner + vendor owner
    });

    it('should not fail if notification insert fails', async () => {
      mockClient.from.mockImplementation((table: string) => {
        if (table === 'charge_templates') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: { lsp_account: { id: 'a', name: 'A', primary_owner_user_id: 'u' } },
                  error: null
                }),
              }),
            }),
          };
        }
        if (table === 'rate_cards') {
          return {
            select: vi.fn().mockReturnValue({
              or: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        if (table === 'accounts') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        if (table === 'notifications') {
          return { insert: vi.fn().mockResolvedValue({ error: { message: 'Insert failed' } }) };
        }
        return {};
      });

      // Should not throw
      await expect(
        service.notifyAffectedUsers('id', 'name', 'summary', 1)
      ).resolves.not.toThrow();
    });
  });
});
