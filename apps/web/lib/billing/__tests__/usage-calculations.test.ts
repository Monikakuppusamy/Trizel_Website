import { describe, it, expect } from 'vitest';
import { 
  calculateUsagePercentage, 
  calculateOverageCharges,
  getUsageAlertThreshold,
  aggregateUsageByPeriod 
} from '../usage-calculations';

describe('Usage Calculations', () => {
  describe('calculateUsagePercentage', () => {
    it('should calculate percentage correctly', () => {
      const result = calculateUsagePercentage(750, 1000);
      expect(result).toBe(75);
    });

    it('should handle zero limit', () => {
      const result = calculateUsagePercentage(100, 0);
      expect(result).toBe(0);
    });

    it('should cap at 100% for unlimited plans', () => {
      const result = calculateUsagePercentage(5000, -1); // -1 indicates unlimited
      expect(result).toBe(0);
    });

    it('should handle usage exceeding limit', () => {
      const result = calculateUsagePercentage(1500, 1000);
      expect(result).toBe(150);
    });
  });

  describe('calculateOverageCharges', () => {
    it('should calculate overage charges correctly', () => {
      const usage = {
        invoices_processed: 1200,
        api_calls_made: 15000,
        rate_cards_created: 55,
      };

      const limits = {
        invoices_processed: 1000,
        api_calls_made: 10000,
        rate_cards_created: 50,
      };

      const rates = {
        invoices_processed: 0.50, // $0.50 per invoice over limit
        api_calls_made: 0.001,    // $0.001 per API call over limit
        rate_cards_created: 2.00,  // $2.00 per rate card over limit
      };

      const charges = calculateOverageCharges(usage, limits, rates);
      
      expect(charges.invoices_processed).toBe(100); // 200 * 0.50
      expect(charges.api_calls_made).toBe(5);       // 5000 * 0.001
      expect(charges.rate_cards_created).toBe(10);  // 5 * 2.00
      expect(charges.total).toBe(115);
    });

    it('should return zero charges when under limits', () => {
      const usage = {
        invoices_processed: 500,
        api_calls_made: 5000,
        rate_cards_created: 25,
      };

      const limits = {
        invoices_processed: 1000,
        api_calls_made: 10000,
        rate_cards_created: 50,
      };

      const rates = {
        invoices_processed: 0.50,
        api_calls_made: 0.001,
        rate_cards_created: 2.00,
      };

      const charges = calculateOverageCharges(usage, limits, rates);
      
      expect(charges.total).toBe(0);
    });
  });

  describe('getUsageAlertThreshold', () => {
    it('should return correct thresholds', () => {
      expect(getUsageAlertThreshold(50)).toEqual([]);
      expect(getUsageAlertThreshold(75)).toEqual(['75%']);
      expect(getUsageAlertThreshold(85)).toEqual(['75%', '80%']);
      expect(getUsageAlertThreshold(95)).toEqual(['75%', '80%', '90%']);
      expect(getUsageAlertThreshold(105)).toEqual(['75%', '80%', '90%', '100%']);
    });
  });

  describe('aggregateUsageByPeriod', () => {
    const usageData = [
      { date: '2024-01-01', invoices: 10, api_calls: 100 },
      { date: '2024-01-02', invoices: 15, api_calls: 150 },
      { date: '2024-01-03', invoices: 20, api_calls: 200 },
      { date: '2024-02-01', invoices: 25, api_calls: 250 },
      { date: '2024-02-02', invoices: 30, api_calls: 300 },
    ];

    it('should aggregate by day', () => {
      const result = aggregateUsageByPeriod(usageData, 'day');
      expect(result.length).toBe(5);
      expect(result[0]).toEqual({
        date: '2024-01-01',
        invoices: 10,
        api_calls: 100,
      });
    });

    it('should aggregate by month', () => {
      const result = aggregateUsageByPeriod(usageData, 'month');
      expect(result.length).toBe(2);
      expect(result[0]).toEqual({
        date: '2024-01',
        invoices: 45,  // 10 + 15 + 20
        api_calls: 450, // 100 + 150 + 200
      });
      expect(result[1]).toEqual({
        date: '2024-02',
        invoices: 55,  // 25 + 30
        api_calls: 550, // 250 + 300
      });
    });

    it('should aggregate by year', () => {
      const result = aggregateUsageByPeriod(usageData, 'year');
      expect(result.length).toBe(1);
      expect(result[0]).toEqual({
        date: '2024',
        invoices: 100,  // Sum of all
        api_calls: 1000, // Sum of all
      });
    });
  });
});