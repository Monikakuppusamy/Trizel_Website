import { describe, it, expect } from 'vitest';
import {
  applyMarkup,
  calculateMarkupAmount,
  aggregateRateCardCharges,
  validateMarkupPercentage,
  formatMarkupDisplay,
  type MarkupType
} from '../markup-calculations';

describe('Rate Card Markup Calculations', () => {
  describe('applyMarkup', () => {
    it('should apply percentage markup correctly', () => {
      expect(applyMarkup(1000, 20, 'percentage')).toBe(1200);
      expect(applyMarkup(500, 15, 'percentage')).toBe(575);
      expect(applyMarkup(2500, 10, 'percentage')).toBe(2750);
    });

    it('should apply fixed markup correctly', () => {
      expect(applyMarkup(1000, 100, 'fixed')).toBe(1100);
      expect(applyMarkup(500, 50, 'fixed')).toBe(550);
      expect(applyMarkup(2500, 200, 'fixed')).toBe(2700);
    });

    it('should handle zero markup', () => {
      expect(applyMarkup(1000, 0, 'percentage')).toBe(1000);
      expect(applyMarkup(1000, 0, 'fixed')).toBe(1000);
    });

    it('should handle negative base amount', () => {
      expect(applyMarkup(-100, 20, 'percentage')).toBe(-120);
      expect(applyMarkup(-100, 50, 'fixed')).toBe(-50);
    });

    it('should handle decimal values', () => {
      expect(applyMarkup(99.99, 10, 'percentage')).toBeCloseTo(109.99, 2);
      expect(applyMarkup(99.99, 0.01, 'fixed')).toBeCloseTo(100, 2);
    });
  });

  describe('calculateMarkupAmount', () => {
    it('should calculate percentage markup amount', () => {
      expect(calculateMarkupAmount(1000, 20, 'percentage')).toBe(200);
      expect(calculateMarkupAmount(500, 15, 'percentage')).toBe(75);
      expect(calculateMarkupAmount(2500, 10, 'percentage')).toBe(250);
    });

    it('should calculate fixed markup amount', () => {
      expect(calculateMarkupAmount(1000, 100, 'fixed')).toBe(100);
      expect(calculateMarkupAmount(500, 50, 'fixed')).toBe(50);
      expect(calculateMarkupAmount(2500, 200, 'fixed')).toBe(200);
    });

    it('should return 0 for zero markup', () => {
      expect(calculateMarkupAmount(1000, 0, 'percentage')).toBe(0);
      expect(calculateMarkupAmount(1000, 0, 'fixed')).toBe(0);
    });
  });

  describe('aggregateRateCardCharges', () => {
    const charges = [
      { charge_code: 'OCEAN-FREIGHT', charge_amount: 1000 },
      { charge_code: 'DOC-FEE', charge_amount: 50 },
      { charge_code: 'HANDLING', charge_amount: 150 },
    ];

    it('should aggregate charges with percentage markup', () => {
      const result = aggregateRateCardCharges(charges, 20, 'percentage');
      
      expect(result.totalBase).toBe(1200);
      expect(result.totalMarkup).toBe(240);
      expect(result.totalWithMarkup).toBe(1440);
      expect(result.charges).toHaveLength(3);
      
      expect(result.charges[0]).toEqual({
        charge_code: 'OCEAN-FREIGHT',
        base_amount: 1000,
        markup_amount: 200,
        total_amount: 1200,
      });
    });

    it('should aggregate charges with fixed markup', () => {
      const result = aggregateRateCardCharges(charges, 100, 'fixed');
      
      expect(result.totalBase).toBe(1200);
      expect(result.totalMarkup).toBe(300); // 100 per charge
      expect(result.totalWithMarkup).toBe(1500);
      expect(result.charges).toHaveLength(3);
      
      expect(result.charges[0]).toEqual({
        charge_code: 'OCEAN-FREIGHT',
        base_amount: 1000,
        markup_amount: 100,
        total_amount: 1100,
      });
    });

    it('should handle empty charges array', () => {
      const result = aggregateRateCardCharges([], 20, 'percentage');
      
      expect(result.totalBase).toBe(0);
      expect(result.totalMarkup).toBe(0);
      expect(result.totalWithMarkup).toBe(0);
      expect(result.charges).toHaveLength(0);
    });

    it('should handle charges with zero amounts', () => {
      const chargesWithZero = [
        { charge_code: 'OCEAN-FREIGHT', charge_amount: 1000 },
        { charge_code: 'WAIVER', charge_amount: 0 },
      ];
      
      const result = aggregateRateCardCharges(chargesWithZero, 20, 'percentage');
      
      expect(result.totalBase).toBe(1000);
      expect(result.totalMarkup).toBe(200);
      expect(result.totalWithMarkup).toBe(1200);
    });
  });

  describe('validateMarkupPercentage', () => {
    it('should validate percentage markup', () => {
      expect(validateMarkupPercentage(20, 'percentage')).toEqual({ isValid: true });
      expect(validateMarkupPercentage(0, 'percentage')).toEqual({ isValid: true });
      expect(validateMarkupPercentage(100, 'percentage')).toEqual({ isValid: true });
    });

    it('should reject negative percentage markup', () => {
      const result = validateMarkupPercentage(-10, 'percentage');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Markup percentage cannot be negative');
    });

    it('should reject percentage markup over 100', () => {
      const result = validateMarkupPercentage(150, 'percentage');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Markup percentage cannot exceed 100%');
    });

    it('should validate fixed markup', () => {
      expect(validateMarkupPercentage(100, 'fixed')).toEqual({ isValid: true });
      expect(validateMarkupPercentage(0, 'fixed')).toEqual({ isValid: true });
      expect(validateMarkupPercentage(10000, 'fixed')).toEqual({ isValid: true });
    });

    it('should reject negative fixed markup', () => {
      const result = validateMarkupPercentage(-50, 'fixed');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Fixed markup amount cannot be negative');
    });

    it('should handle decimal values', () => {
      expect(validateMarkupPercentage(15.5, 'percentage')).toEqual({ isValid: true });
      expect(validateMarkupPercentage(99.99, 'fixed')).toEqual({ isValid: true });
    });
  });

  describe('formatMarkupDisplay', () => {
    it('should format percentage markup', () => {
      expect(formatMarkupDisplay(20, 'percentage')).toBe('+20%');
      expect(formatMarkupDisplay(15.5, 'percentage')).toBe('+15.5%');
      expect(formatMarkupDisplay(0, 'percentage')).toBe('+0%');
    });

    it('should format fixed markup in USD', () => {
      expect(formatMarkupDisplay(100, 'fixed')).toBe('+$100.00');
      expect(formatMarkupDisplay(50.5, 'fixed')).toBe('+$50.50');
      expect(formatMarkupDisplay(0, 'fixed')).toBe('+$0.00');
    });

    it('should format fixed markup in other currencies', () => {
      expect(formatMarkupDisplay(100, 'fixed', 'EUR')).toMatch(/\+.*100/);
      expect(formatMarkupDisplay(100, 'fixed', 'GBP')).toMatch(/\+.*100/);
    });

    it('should handle large numbers', () => {
      expect(formatMarkupDisplay(10000, 'fixed')).toBe('+$10,000.00');
      expect(formatMarkupDisplay(99.99, 'percentage')).toBe('+99.99%');
    });
  });
});