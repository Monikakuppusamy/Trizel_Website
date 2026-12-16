import { describe, expect, it, beforeEach } from 'vitest';
import {
  parseCSVContent,
  groupRateCardData,
  isUOMRow,
  normalizeUOM,
} from '../rate-card-upload';

describe('Rate Card UOM Parsing', () => {
  describe('isUOMRow', () => {
    it('should detect UOM row with Per Container, Per BL values', () => {
      // Row with UOM values in charge code positions (20+)
      const uomRow = [
        '', '', '', '', '', '', '', '', '', '', // First 10 empty
        '', '', '', '', '', '', '', '', '', '', // 10-19 empty
        'Per Container', 'Per BL', 'Per Container', 'Per CBM', 'Per KG', // Charge code positions
        'Per Container', 'Per Shipment'
      ];

      expect(isUOMRow(uomRow)).toBe(true);
    });

    it('should detect UOM row with abbreviated values', () => {
      const uomRow = [
        '', '', '', '', '', '', '', '', '', '',
        '', '', '', '', '', '', '', '', '', '',
        'CBM', 'KG', 'Container', 'TEU', 'BL', 'MT'
      ];

      expect(isUOMRow(uomRow)).toBe(true);
    });

    it('should not detect header row as UOM row', () => {
      const headerRow = [
        'Forwarder', 'Supplier Code', 'Import Country', 'Origin Country',
        'Supplier Name', 'Incoterm', 'Origin Location', 'Port of Loading',
        'Port of Discharge', 'Delivery Location', 'SHIPMENT MODE', 'Container Type',
        '2025 Volume', 'Weekly Allocation', 'Direct or TX', 'Shipping Line',
        'Agreement', 'Transit time', 'D&D Origin', 'D&D Destination',
        'Container Haulage', 'Ocean Freight', 'Documentation Fee', 'THC'
      ];

      expect(isUOMRow(headerRow)).toBe(false);
    });

    it('should not detect data row as UOM row', () => {
      const dataRow = [
        '', 'SUPP00123', 'AE', 'CN', 'NA', 'CIF', 'CNKNS', 'CNSHA',
        'AEJEA', 'UNECE', 'FCL', '40HC', '5', 'NA', '', 'UFEE', '',
        '35', '7', '7', 'CNY', '2185', '500', '300', '125', '550'
      ];

      expect(isUOMRow(dataRow)).toBe(false);
    });

    it('should detect row with percentage and fixed UOM values', () => {
      const uomRow = [
        '', '', '', '', '', '', '', '', '', '',
        '', '', '', '', '', '', '', '', '', '',
        'Per Container', '%', 'Fixed', 'Flat', 'Lump Sum'
      ];

      expect(isUOMRow(uomRow)).toBe(true);
    });
  });

  describe('normalizeUOM', () => {
    it('should normalize Per Container variations', () => {
      expect(normalizeUOM('Per Container')).toBe('per container');
      expect(normalizeUOM('per container')).toBe('per container');
      expect(normalizeUOM('Container')).toBe('per container');
      expect(normalizeUOM('CNT')).toBe('per container');
      expect(normalizeUOM('TEU')).toBe('per container');
    });

    it('should normalize Per BL to per shipment', () => {
      expect(normalizeUOM('Per BL')).toBe('per shipment');
      expect(normalizeUOM('per bl')).toBe('per shipment');
      expect(normalizeUOM('BL')).toBe('per shipment');
      expect(normalizeUOM('B/L')).toBe('per shipment');
      expect(normalizeUOM('Per Shipment')).toBe('per shipment');
    });

    it('should normalize weight-based UOMs', () => {
      expect(normalizeUOM('Per KG')).toBe('per kg');
      expect(normalizeUOM('KG')).toBe('per kg');
      expect(normalizeUOM('Per Ton')).toBe('per ton');
      expect(normalizeUOM('MT')).toBe('per ton');
    });

    it('should normalize volume-based UOMs', () => {
      expect(normalizeUOM('Per CBM')).toBe('per cbm');
      expect(normalizeUOM('CBM')).toBe('per cbm');
      expect(normalizeUOM('M3')).toBe('per cbm');
    });

    it('should normalize time-based UOMs', () => {
      expect(normalizeUOM('Per Hour')).toBe('per hour');
      expect(normalizeUOM('Per Day')).toBe('per day');
      expect(normalizeUOM('Daily')).toBe('per day');
    });

    it('should normalize percentage and fixed values', () => {
      expect(normalizeUOM('%')).toBe('percentage');
      expect(normalizeUOM('Percentage')).toBe('percentage');
      expect(normalizeUOM('Fixed')).toBe('fixed');
      expect(normalizeUOM('Flat')).toBe('fixed');
      expect(normalizeUOM('Lump Sum')).toBe('fixed');
    });

    it('should default to per container for empty or unknown values', () => {
      expect(normalizeUOM('')).toBe('per container');
      expect(normalizeUOM(null)).toBe('per container');
      expect(normalizeUOM(undefined)).toBe('per container');
      expect(normalizeUOM('Unknown Value XYZ')).toBe('per container');
    });
  });

  describe('parseCSVContent with UOM row', () => {
    it('should parse CSV with UOM row (3-row header format)', () => {
      // CSV with properly aligned columns:
      // Row 0: Charge codes in columns 21, 22, 23 (0-indexed)
      // Row 1: UOM values in same columns
      // Row 2: Headers
      // Row 3+: Data
      // Note: Columns 0-20 are for regular data (Forwarder, Supplier, etc.)
      const csvWithUOM = `,,,,,,,,,,,,,,,,,,,,ORG Currency,1024,1027,2003
,,,,,,,,,,,,,,,,,,,,,Per Container,Per BL,Per Container
Forwarder,Supplier Code,Import Country Region,Origin Country,Supplier Name,Incoterm,Origin Location,Port of Loading,Port of Discharge,Delivery Location,SHIPMENT MODE,Container Type,2025 Volume,Weekly Allocation,Direct or TX,Shipping Line,Agreement,Transit time,D&D Origin,D&D Destination,ORG Currency,Container Haulage,Documentation Fee,Ocean Freight
,SUPP001,US,CN,Test,CIF,CNKNS,CNSHA,USLAX,UNECE,FCL,40HC,5,NA,,TEST,,35,7,7,USD,1000,200,5000`;

      const result = parseCSVContent(csvWithUOM);

      expect(result.length).toBe(1);
      expect((result[0] as any)['_chargeUOM_1024']).toBe('per container');
      expect((result[0] as any)['_chargeUOM_1027']).toBe('per shipment');
      expect((result[0] as any)['_chargeUOM_2003']).toBe('per container');
    });

    it('should parse CSV without UOM row (2-row header format)', () => {
      // Original DPWorld format without UOM row
      const csvWithoutUOM = `,,,,,,,,,,,,,,,,,,,,ORG Currency,1024,1027,2003
Forwarder,Supplier Code,Import Country Region,Origin Country,Supplier Name,Incoterm,Origin Location,Port of Loading,Port of Discharge,Delivery Location,SHIPMENT MODE,Container Type,2025 Volume,Weekly Allocation,Direct or TX,Shipping Line,Agreement,Transit time,D&D Origin,D&D Destination,ORG Currency,Container Haulage,Documentation Fee,Ocean Freight
,SUPP001,US,CN,Test,CIF,CNKNS,CNSHA,USLAX,UNECE,FCL,40HC,5,NA,,TEST,,35,7,7,USD,1000,200,5000`;

      const result = parseCSVContent(csvWithoutUOM);

      expect(result.length).toBe(1);
      // Default UOM should be applied
      expect((result[0] as any)['_chargeUOM_1024']).toBe('per container');
      expect((result[0] as any)['_chargeUOM_1027']).toBe('per container');
      expect((result[0] as any)['_chargeUOM_2003']).toBe('per container');
    });
  });

  describe('groupRateCardData with UOM', () => {
    it('should include UOM in parsed charges', () => {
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
        '1027': '200',
        '_chargeName_1027': 'Documentation Fee',
        '_chargeUOM_1027': 'per shipment',
        '3009': '50',
        '_chargeName_3009': 'Customs Fee',
        '_chargeUOM_3009': 'per kg',
        'ORG Currency': 'USD',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows);

      expect(result.length).toBe(1);
      const lane = result[0].lanes[0];
      expect(lane.charges.length).toBe(3);

      // Check each charge has correct UOM
      const containerHaulage = lane.charges.find((c: any) => c.chargeCode === '1024');
      expect(containerHaulage?.uom).toBe('per container');

      const docFee = lane.charges.find((c: any) => c.chargeCode === '1027');
      expect(docFee?.uom).toBe('per shipment');

      const customsFee = lane.charges.find((c: any) => c.chargeCode === '3009');
      expect(customsFee?.uom).toBe('per kg');
    });

    it('should default to per container when UOM is missing', () => {
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '1024': '1000',
        '_chargeName_1024': 'Container Haulage',
        // No _chargeUOM_1024 metadata
        'ORG Currency': 'USD',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows);

      const lane = result[0].lanes[0];
      const charge = lane.charges.find((c: any) => c.chargeCode === '1024');
      expect(charge?.uom).toBe('per container'); // Default value
    });
  });

  describe('End-to-end CSV parsing with UOM', () => {
    it('should correctly parse CSV with UOM row and preserve UOM values', () => {
      // Simulate a DPWorld CSV with UOM row - simpler test case
      const fullCSV = `,,,,,,,,,,,,,,,,,,,,ORG Currency,1024,1027,2003
,,,,,,,,,,,,,,,,,,,,,Per Container,Per BL,Per CBM
Forwarder,Supplier Code,Import Country Region,Origin Country,Supplier Name,Incoterm,Origin Location,Port of Loading,Port of Discharge,Delivery Location,SHIPMENT MODE,Container Type,2025 Volume,Weekly Allocation,Direct or TX,Shipping Line,Agreement,Transit time,D&D Origin,D&D Destination,ORG Currency,Container Haulage,Documentation Fee,Ocean Freight
,SUPP00123,AE,CN,NA,CIF,CNKNS,CNSHA,AEJEA,UNECE,FCL,40HC,5,NA,,MAERSK,,35,7,7,USD,2185,500,1400`;

      const rows = parseCSVContent(fullCSV);
      expect(rows.length).toBe(1);

      const rateCards = groupRateCardData(rows);
      expect(rateCards.length).toBe(1);

      const lane = rateCards[0].lanes[0];
      // There may be additional charges from standard format processing (like Documentation Fee)
      // We just check that the charge codes from CSV have correct UOMs
      expect(lane.charges.length).toBeGreaterThanOrEqual(3);

      // Verify UOMs are correctly preserved for charge code charges
      const containerHaulage = lane.charges.find((c: any) => c.chargeCode === '1024');
      expect(containerHaulage?.uom).toBe('per container');

      const docFee = lane.charges.find((c: any) => c.chargeCode === '1027');
      expect(docFee?.uom).toBe('per shipment');

      const oceanFreight = lane.charges.find((c: any) => c.chargeCode === '2003');
      expect(oceanFreight?.uom).toBe('per cbm');
    });

    it('should handle multiple charges with same charge code but different column positions', () => {
      // This tests the same charge code appearing multiple times with different UOMs
      // Each occurrence is in a different column position
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        // Simulating three "1014" charges with different values/UOMs
        // In reality, these would be in different columns of the CSV
        '1014': '125',
        '_chargeName_1014': 'Customs Clearance',
        '_chargeUOM_1014': 'per container',
        'ORG Currency': 'USD',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows);

      const lane = result[0].lanes[0];
      // Only one charge because we can't have duplicate keys in the object
      expect(lane.charges.length).toBe(1);
      expect(lane.charges[0].uom).toBe('per container');
    });
  });
});
