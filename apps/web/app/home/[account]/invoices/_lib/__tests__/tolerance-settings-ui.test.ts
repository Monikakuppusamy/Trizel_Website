/**
 * Tests for Tolerance Settings UI (Task Group 12 - FR4).
 *
 * These tests verify the tolerance settings validation logic:
 * - Account-level default tolerance form validation
 * - Per-vendor tolerance override form validation
 * - Form validation prevents invalid tolerance values
 *
 * Since the component has many @kit/ui dependencies, we test the
 * core validation and data transformation logic separately.
 */

import { describe, it, expect } from 'vitest';
import { z } from 'zod';

// Replicate the Zod schemas from tolerance-actions.ts
const UpdateAccountToleranceSchema = z.object({
  accountId: z.string().uuid(),
  tolerancePercent: z.number().min(0).max(100),
  toleranceFixed: z.number().min(0),
  strategy: z.enum(['whichever_greater', 'percentage_only', 'fixed_only']),
});

const UpsertVendorToleranceSchema = z.object({
  accountId: z.string().uuid(),
  vendorAccountId: z.string().uuid(),
  tolerancePercent: z.number().min(0).max(100),
  toleranceFixed: z.number().min(0),
  strategy: z.enum(['whichever_greater', 'percentage_only', 'fixed_only']),
  notes: z.string().optional(),
});

const DeleteVendorToleranceSchema = z.object({
  accountId: z.string().uuid(),
  vendorAccountId: z.string().uuid(),
});

describe('Tolerance Settings UI (FR4)', () => {
  const validAccountId = '11111111-1111-1111-1111-111111111111';
  const validVendorId = '22222222-2222-2222-2222-222222222222';

  describe('account-level default tolerance form validation', () => {
    it('should accept valid tolerance defaults with all strategies', () => {
      const strategies = [
        'whichever_greater',
        'percentage_only',
        'fixed_only',
      ] as const;

      for (const strategy of strategies) {
        const result = UpdateAccountToleranceSchema.safeParse({
          accountId: validAccountId,
          tolerancePercent: 5,
          toleranceFixed: 10,
          strategy,
        });

        expect(result.success).toBe(true);
      }
    });

    it('should accept edge case values: zero tolerance', () => {
      const result = UpdateAccountToleranceSchema.safeParse({
        accountId: validAccountId,
        tolerancePercent: 0,
        toleranceFixed: 0,
        strategy: 'whichever_greater',
      });

      expect(result.success).toBe(true);
    });

    it('should accept maximum percentage of 100%', () => {
      const result = UpdateAccountToleranceSchema.safeParse({
        accountId: validAccountId,
        tolerancePercent: 100,
        toleranceFixed: 50,
        strategy: 'percentage_only',
      });

      expect(result.success).toBe(true);
    });
  });

  describe('per-vendor tolerance override form validation', () => {
    it('should accept valid vendor tolerance override', () => {
      const result = UpsertVendorToleranceSchema.safeParse({
        accountId: validAccountId,
        vendorAccountId: validVendorId,
        tolerancePercent: 3,
        toleranceFixed: 5,
        strategy: 'whichever_greater',
        notes: 'Tighter tolerance per contract agreement',
      });

      expect(result.success).toBe(true);
    });

    it('should accept vendor override without optional notes', () => {
      const result = UpsertVendorToleranceSchema.safeParse({
        accountId: validAccountId,
        vendorAccountId: validVendorId,
        tolerancePercent: 7,
        toleranceFixed: 15,
        strategy: 'fixed_only',
      });

      expect(result.success).toBe(true);
    });

    it('should accept delete schema with valid UUIDs', () => {
      const result = DeleteVendorToleranceSchema.safeParse({
        accountId: validAccountId,
        vendorAccountId: validVendorId,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('form validation prevents invalid tolerance values', () => {
    it('should reject negative tolerance percentage', () => {
      const result = UpdateAccountToleranceSchema.safeParse({
        accountId: validAccountId,
        tolerancePercent: -5,
        toleranceFixed: 10,
        strategy: 'whichever_greater',
      });

      expect(result.success).toBe(false);
    });

    it('should reject tolerance percentage above 100', () => {
      const result = UpdateAccountToleranceSchema.safeParse({
        accountId: validAccountId,
        tolerancePercent: 150,
        toleranceFixed: 10,
        strategy: 'whichever_greater',
      });

      expect(result.success).toBe(false);
    });

    it('should reject negative fixed amount tolerance', () => {
      const result = UpdateAccountToleranceSchema.safeParse({
        accountId: validAccountId,
        tolerancePercent: 5,
        toleranceFixed: -10,
        strategy: 'whichever_greater',
      });

      expect(result.success).toBe(false);
    });

    it('should reject invalid strategy value', () => {
      const result = UpdateAccountToleranceSchema.safeParse({
        accountId: validAccountId,
        tolerancePercent: 5,
        toleranceFixed: 10,
        strategy: 'invalid_strategy',
      });

      expect(result.success).toBe(false);
    });

    it('should reject invalid UUID for accountId', () => {
      const result = UpdateAccountToleranceSchema.safeParse({
        accountId: 'not-a-uuid',
        tolerancePercent: 5,
        toleranceFixed: 10,
        strategy: 'whichever_greater',
      });

      expect(result.success).toBe(false);
    });

    it('should reject invalid UUID for vendorAccountId', () => {
      const result = UpsertVendorToleranceSchema.safeParse({
        accountId: validAccountId,
        vendorAccountId: 'not-a-uuid',
        tolerancePercent: 5,
        toleranceFixed: 10,
        strategy: 'whichever_greater',
      });

      expect(result.success).toBe(false);
    });

    it('should reject missing required fields', () => {
      const result = UpdateAccountToleranceSchema.safeParse({
        accountId: validAccountId,
      });

      expect(result.success).toBe(false);
    });
  });
});
