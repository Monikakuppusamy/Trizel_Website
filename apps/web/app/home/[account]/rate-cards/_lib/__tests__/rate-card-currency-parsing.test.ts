import { describe, expect, it } from 'vitest';
import {
  parseCSVContent,
  groupRateCardData,
} from '../rate-card-upload';

describe('Rate Card Charge-Specific Currency Parsing', () => {
  describe('groupRateCardData currency assignment via resolvedCurrency', () => {
    it('should assign resolved currency from nearest currency column to charge', () => {
      // Simulates: CNY column | charge 1024 | charge 1027 | USD column | charge 2003
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '1024': '1000',
        '_chargeName_1024': 'Container Haulage',
        '_chargeUOM_1024': 'per container',
        '_resolvedCurrency_1024': 'CNY',
        '1027': '200',
        '_chargeName_1027': 'Documentation Fee',
        '_chargeUOM_1027': 'per shipment',
        '_resolvedCurrency_1027': 'CNY',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows);
      const lane = result[0].lanes[0];

      const charge1024 = lane.charges.find((c: any) => c.chargeCode === '1024');
      expect(charge1024?.currency).toBe('CNY');

      const charge1027 = lane.charges.find((c: any) => c.chargeCode === '1027');
      expect(charge1027?.currency).toBe('CNY');
    });

    it('should handle multiple currency sections with different currencies', () => {
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '2003': '5000',
        '_chargeName_2003': 'Ocean Freight',
        '_chargeUOM_2003': 'per container',
        '_resolvedCurrency_2003': 'USD',
        '2008': '300',
        '_chargeName_2008': 'Bunker Adjustment Factor',
        '_chargeUOM_2008': 'per container',
        '_resolvedCurrency_2008': 'USD',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows);
      const lane = result[0].lanes[0];

      lane.charges.forEach((charge: any) => {
        expect(charge.currency).toBe('USD');
      });
    });

    it('should handle mixed currencies across charges', () => {
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'AEJEA',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '1024': '2185',
        '_chargeName_1024': 'Container Haulage',
        '_chargeUOM_1024': 'per container',
        '_resolvedCurrency_1024': 'CNY',
        '2003': '1400',
        '_chargeName_2003': 'Ocean Freight',
        '_chargeUOM_2003': 'per container',
        '_resolvedCurrency_2003': 'USD',
        '3009': '385',
        '_chargeName_3009': 'Destination THC',
        '_chargeUOM_3009': 'per container',
        '_resolvedCurrency_3009': 'AED',
        '4001': '100',
        '_chargeName_4001': 'Cargo Management Fee',
        '_chargeUOM_4001': 'per shipment',
        '_resolvedCurrency_4001': 'GBP',
        'Currency': 'GBP'
      }] as any[];

      const result = groupRateCardData(rows);
      const lane = result[0].lanes[0];

      expect(lane.charges.find((c: any) => c.chargeCode === '1024')?.currency).toBe('CNY');
      expect(lane.charges.find((c: any) => c.chargeCode === '2003')?.currency).toBe('USD');
      expect(lane.charges.find((c: any) => c.chargeCode === '3009')?.currency).toBe('AED');
      expect(lane.charges.find((c: any) => c.chargeCode === '4001')?.currency).toBe('GBP');
    });

    it('should fallback to USD when no resolved currency is set', () => {
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '1024': '1000',
        '_chargeName_1024': 'Container Haulage',
        '_chargeUOM_1024': 'per container',
        // No _resolvedCurrency_1024 -> should fallback to USD
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows);
      const lane = result[0].lanes[0];

      const charge = lane.charges.find((c: any) => c.chargeCode === '1024');
      expect(charge?.currency).toBe('USD');
    });

    it('should correctly parse and assign currencies from full CSV format', () => {
      // Build a properly aligned CSV that matches the actual format
      // Currency columns interspersed with charge columns
      const row0Parts = new Array(35).fill('');
      row0Parts[21] = '1024'; // Origin charge
      row0Parts[22] = '1027'; // Origin charge
      row0Parts[29] = '2003'; // PTP charge
      row0Parts[33] = '3009'; // Destination charge
      row0Parts[34] = '3031'; // Destination charge

      const row1Parts = new Array(35).fill('');
      row1Parts[0] = 'Forwarder';
      row1Parts[1] = 'Supplier Code';
      row1Parts[2] = 'Import Country Region';
      row1Parts[3] = 'Origin Country';
      row1Parts[4] = 'Supplier Name';
      row1Parts[5] = 'Incoterm';
      row1Parts[6] = 'Origin Location';
      row1Parts[7] = 'Port of Loading';
      row1Parts[8] = 'Port of Discharge';
      row1Parts[9] = 'Delivery Location';
      row1Parts[10] = 'SHIPMENT MODE';
      row1Parts[11] = 'Container Type';
      row1Parts[12] = '2025 Volume';
      row1Parts[13] = 'Weekly Allocation';
      row1Parts[14] = 'Direct or TX';
      row1Parts[15] = 'Shipping Line';
      row1Parts[16] = 'Agreement';
      row1Parts[17] = 'Transit time';
      row1Parts[18] = 'D&D Origin';
      row1Parts[19] = 'D&D Destination';
      row1Parts[20] = 'ORG Currency';
      row1Parts[21] = 'Container Haulage';
      row1Parts[22] = 'Origin Documentation Fee';
      row1Parts[28] = 'PTP  Currency';
      row1Parts[29] = 'Ocean Freight';
      row1Parts[32] = 'Destination Charge Currency';
      row1Parts[33] = 'Destination THC';
      row1Parts[34] = 'Destination Documentation Fee';

      const row2Parts = new Array(35).fill('');
      row2Parts[1] = 'SUPP00123';
      row2Parts[2] = 'AE';
      row2Parts[3] = 'CN';
      row2Parts[4] = 'NA';
      row2Parts[5] = 'CIF';
      row2Parts[6] = 'CNKNS';
      row2Parts[7] = 'CNSHA';
      row2Parts[8] = 'AEJEA';
      row2Parts[9] = 'UNECE';
      row2Parts[10] = 'FCL';
      row2Parts[11] = '40HC';
      row2Parts[12] = '5';
      row2Parts[17] = '35';
      row2Parts[18] = '7';
      row2Parts[19] = '7';
      row2Parts[20] = 'CNY';
      row2Parts[21] = '2185';
      row2Parts[22] = '500';
      row2Parts[28] = 'USD';
      row2Parts[29] = '1400';
      row2Parts[32] = 'AED';
      row2Parts[33] = '385';
      row2Parts[34] = '60';

      const fullCSV = [
        row0Parts.join(','),
        row1Parts.join(','),
        row2Parts.join(',')
      ].join('\n');

      const rows = parseCSVContent(fullCSV);
      expect(rows.length).toBe(1);

      const rateCards = groupRateCardData(rows);
      expect(rateCards.length).toBe(1);

      const lane = rateCards[0].lanes[0];

      // Charges after ORG Currency (col 20) should have CNY
      const charge1024 = lane.charges.find((c: any) => c.chargeCode === '1024');
      expect(charge1024?.currency).toBe('CNY');
      const charge1027 = lane.charges.find((c: any) => c.chargeCode === '1027');
      expect(charge1027?.currency).toBe('CNY');

      // Charges after PTP Currency (col 28) should have USD
      const charge2003 = lane.charges.find((c: any) => c.chargeCode === '2003');
      expect(charge2003?.currency).toBe('USD');

      // Charges after Destination Currency (col 32) should have AED
      const charge3009 = lane.charges.find((c: any) => c.chargeCode === '3009');
      expect(charge3009?.currency).toBe('AED');
      const charge3031 = lane.charges.find((c: any) => c.chargeCode === '3031');
      expect(charge3031?.currency).toBe('AED');
    });
  });

  describe('Segment from DB via chargeCodeSegmentMap', () => {
    it('should use DB segment for charge type classification', () => {
      // Charge 2018 is PTP in the DB, even though it might appear near origin columns
      const segmentMap = new Map([
        ['2018', 'PTP'],
        ['1024', 'ORG'],
      ]);

      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '2018': '500',
        '_chargeName_2018': 'Emergency Risk Surcharge',
        '_chargeUOM_2018': 'per container',
        '_resolvedCurrency_2018': 'CNY',
        '1024': '1000',
        '_chargeName_1024': 'Container Haulage',
        '_chargeUOM_1024': 'per container',
        '_resolvedCurrency_1024': 'CNY',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows, segmentMap);
      const lane = result[0].lanes[0];

      // 2018 should be PTP (from DB), not origin (from column position)
      const charge2018 = lane.charges.find((c: any) => c.chargeCode === '2018');
      expect(charge2018?.type).toBe('ptp');

      // 1024 should be origin (from DB)
      const charge1024 = lane.charges.find((c: any) => c.chargeCode === '1024');
      expect(charge1024?.type).toBe('origin');
    });

    it('should default to management when no DB segment available', () => {
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '9999': '100',
        '_chargeName_9999': 'Unknown Charge',
        '_chargeUOM_9999': 'per container',
        '_resolvedCurrency_9999': 'USD',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows); // no segment map
      const lane = result[0].lanes[0];

      const charge = lane.charges.find((c: any) => c.chargeCode === '9999');
      expect(charge?.type).toBe('management');
    });
  });
});
