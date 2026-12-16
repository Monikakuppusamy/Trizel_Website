import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TemplateVersionService } from '../_lib/server/template-version.service';

// Mock Supabase client
const mockClient = {
  rpc: vi.fn(),
  from: vi.fn(),
};

describe('TemplateVersionService', () => {
  let service: TemplateVersionService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new TemplateVersionService(mockClient as any);
  });

  describe('createVersion', () => {
    it('should create a new version via RPC', async () => {
      const templateId = 'test-template-id';
      const changeSummary = 'Added 2 charges';
      const versionId = 'new-version-id';

      mockClient.rpc.mockResolvedValueOnce({ data: versionId, error: null });

      const result = await service.createVersion(templateId, changeSummary);

      expect(mockClient.rpc).toHaveBeenCalledWith('create_template_version', {
        p_template_id: templateId,
        p_change_summary: changeSummary,
      });
      expect(result).toBe(versionId);
    });

    it('should return null on RPC error', async () => {
      mockClient.rpc.mockResolvedValueOnce({ data: null, error: { message: 'RPC error' } });

      const result = await service.createVersion('test-id');

      expect(result).toBeNull();
    });
  });

  describe('getVersionHistory', () => {
    it('should fetch version history ordered by version number descending', async () => {
      const templateId = 'test-template-id';
      const mockVersions = [
        { id: 'v2', version_number: 2, change_summary: 'Change 2' },
        { id: 'v1', version_number: 1, change_summary: 'Initial' },
      ];

      const mockSelect = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({ data: mockVersions, error: null }),
        }),
      });
      mockClient.from.mockReturnValue({ select: mockSelect });

      const result = await service.getVersionHistory(templateId);

      expect(mockClient.from).toHaveBeenCalledWith('charge_template_versions');
      expect(result).toEqual(mockVersions);
    });

    it('should return empty array on error', async () => {
      const mockSelect = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({ data: null, error: { message: 'Error' } }),
        }),
      });
      mockClient.from.mockReturnValue({ select: mockSelect });

      const result = await service.getVersionHistory('test-id');

      expect(result).toEqual([]);
    });
  });

  describe('generateChangeSummary', () => {
    it('should generate summary for added charges', () => {
      const oldCharges = [
        { charge_code_id: 'c1', amount: 100 },
      ];
      const newCharges = [
        { charge_code_id: 'c1', amount: 100 },
        { charge_code_id: 'c2', amount: 200 },
      ];

      const summary = service.generateChangeSummary(oldCharges, newCharges);

      expect(summary).toBe('Added 1 charge');
    });

    it('should generate summary for removed charges', () => {
      const oldCharges = [
        { charge_code_id: 'c1', amount: 100 },
        { charge_code_id: 'c2', amount: 200 },
      ];
      const newCharges = [
        { charge_code_id: 'c1', amount: 100 },
      ];

      const summary = service.generateChangeSummary(oldCharges, newCharges);

      expect(summary).toBe('removed 1 charge');
    });

    it('should generate summary for modified charges', () => {
      const oldCharges = [
        { charge_code_id: 'c1', amount: 100 },
      ];
      const newCharges = [
        { charge_code_id: 'c1', amount: 150 },
      ];

      const summary = service.generateChangeSummary(oldCharges, newCharges);

      expect(summary).toBe('modified 1 charge');
    });

    it('should generate combined summary for multiple changes', () => {
      const oldCharges = [
        { charge_code_id: 'c1', amount: 100 },
        { charge_code_id: 'c2', amount: 200 },
      ];
      const newCharges = [
        { charge_code_id: 'c1', amount: 150 },
        { charge_code_id: 'c3', amount: 300 },
      ];

      const summary = service.generateChangeSummary(oldCharges, newCharges);

      expect(summary).toContain('Added 1 charge');
      expect(summary).toContain('modified 1 charge');
      expect(summary).toContain('removed 1 charge');
    });

    it('should return "No charge changes" when nothing changed', () => {
      const charges = [
        { charge_code_id: 'c1', amount: 100 },
      ];

      const summary = service.generateChangeSummary(charges, charges);

      expect(summary).toBe('No charge changes');
    });
  });
});
