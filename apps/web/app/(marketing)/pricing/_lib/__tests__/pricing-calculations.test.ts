import { describe, it, expect } from 'vitest';
import {
  calculateAnnualDiscount,
  filterPricingByRole,
  formatPricingDisplay,
  sortPricingTiers
} from '../pricing-calculations';

describe('Pricing Calculations', () => {
  describe('calculateAnnualDiscount', () => {
    it('should calculate correct discount percentage', () => {
      expect(calculateAnnualDiscount(100, 1000)).toBe(17); // (1200-1000)/1200 = 16.67%
      expect(calculateAnnualDiscount(50, 500)).toBe(17); // (600-500)/600 = 16.67%
      expect(calculateAnnualDiscount(149, 1499)).toBe(16); // (1788-1499)/1788 = 16.16%
    });

    it('should return 0 for no discount', () => {
      expect(calculateAnnualDiscount(100, 1200)).toBe(0);
      expect(calculateAnnualDiscount(50, 600)).toBe(0);
    });

    it('should handle zero or negative monthly price', () => {
      expect(calculateAnnualDiscount(0, 100)).toBe(0);
      expect(calculateAnnualDiscount(-10, 100)).toBe(0);
    });

    it('should handle case where yearly is more expensive', () => {
      expect(calculateAnnualDiscount(100, 1300)).toBe(-8); // Negative discount
    });
  });

  describe('filterPricingByRole', () => {
    const tiers: any[] = [
      { id: '1', target_roles: ['customer'], is_active: true },
      { id: '2', target_roles: ['customer', 'shipper'], is_active: true },
      { id: '3', target_roles: ['shipper', 'lsp'], is_active: true },
      { id: '4', target_roles: ['lsp'], is_active: false },
      { id: '5', target_roles: ['customer'], is_active: false },
    ];

    it('should filter tiers by customer role', () => {
      const result = filterPricingByRole(tiers, 'customer');
      expect(result).toHaveLength(2);
      expect((result[0] as any).id).toBe('1');
      expect((result[1] as any).id).toBe('2');
    });

    it('should filter tiers by shipper role', () => {
      const result = filterPricingByRole(tiers, 'shipper');
      expect(result).toHaveLength(2);
      expect((result[0] as any).id).toBe('2');
      expect((result[1] as any).id).toBe('3');
    });

    it('should filter tiers by lsp role', () => {
      const result = filterPricingByRole(tiers, 'lsp');
      expect(result).toHaveLength(1);
      expect((result[0] as any).id).toBe('3');
    });

    it('should return empty array for unknown role', () => {
      const result = filterPricingByRole(tiers, 'unknown');
      expect(result).toHaveLength(0);
    });

    it('should only return active tiers', () => {
      const result = filterPricingByRole(tiers, 'lsp');
      expect(result.every(tier => tier.is_active)).toBe(true);
    });
  });

  describe('formatPricingDisplay', () => {
    it('should format USD prices correctly', () => {
      expect(formatPricingDisplay(99)).toBe('$99');
      expect(formatPricingDisplay(149)).toBe('$149');
      expect(formatPricingDisplay(1499)).toBe('$1,499');
      expect(formatPricingDisplay(10000)).toBe('$10,000');
    });

    it('should handle null prices', () => {
      expect(formatPricingDisplay(null)).toBe('Contact Sales');
      expect(formatPricingDisplay(undefined as any)).toBe('Contact Sales');
    });

    it('should handle zero price', () => {
      expect(formatPricingDisplay(0)).toBe('$0');
    });

    it('should format other currencies', () => {
      expect(formatPricingDisplay(99, 'EUR')).toMatch(/€|EUR/);
      expect(formatPricingDisplay(99, 'GBP')).toMatch(/£|GBP/);
    });
  });

  describe('sortPricingTiers', () => {
    it('should sort by sort_order first', () => {
      const tiers = [
        { sort_order: 3, price_monthly: 50 },
        { sort_order: 1, price_monthly: 100 },
        { sort_order: 2, price_monthly: 75 },
      ];
      
      const sorted = sortPricingTiers(tiers);
      expect(sorted[0]!.sort_order).toBe(1);
      expect(sorted[1]!.sort_order).toBe(2);
      expect(sorted[2]!.sort_order).toBe(3);
    });

    it('should sort by price when sort_order is the same', () => {
      const tiers = [
        { sort_order: 1, price_monthly: 100 },
        { sort_order: 1, price_monthly: 50 },
        { sort_order: 1, price_monthly: 75 },
      ];

      const sorted = sortPricingTiers(tiers);
      expect(sorted[0]!.price_monthly).toBe(50);
      expect(sorted[1]!.price_monthly).toBe(75);
      expect(sorted[2]!.price_monthly).toBe(100);
    });

    it('should place null prices last', () => {
      const tiers = [
        { sort_order: 1, price_monthly: null },
        { sort_order: 1, price_monthly: 50 },
        { sort_order: 1, price_monthly: null },
        { sort_order: 1, price_monthly: 100 },
      ];

      const sorted = sortPricingTiers(tiers);
      expect(sorted[0]!.price_monthly).toBe(50);
      expect(sorted[1]!.price_monthly).toBe(100);
      expect(sorted[2]!.price_monthly).toBe(null);
      expect(sorted[3]!.price_monthly).toBe(null);
    });

    it('should not mutate original array', () => {
      const tiers = [
        { sort_order: 3, price_monthly: 50 },
        { sort_order: 1, price_monthly: 100 },
      ];
      const original = [...tiers];
      
      sortPricingTiers(tiers);
      expect(tiers).toEqual(original);
    });
  });
});