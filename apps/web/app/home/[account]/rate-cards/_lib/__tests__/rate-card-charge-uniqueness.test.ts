import { describe, expect, it } from 'vitest';
import {
  parseCSVContent,
  groupRateCardData,
} from '../rate-card-upload';

/**
 * RC-24: rate card charge uniqueness rules
 * ---------------------------------------------------------------
 * - Dedupe key: (charge_code, uom, currency)
 * - Same (code, uom, currency) on a lane → genuine duplicate, SUMMED
 * - Same (code, uom), different currency on a lane → valid multi-currency,
 *   preserved as distinct rows
 * - Never silent drop; sum-merges are surfaced via ParsedRateCard.summedDuplicates
 *
 * Corresponding DB constraint:
 *   unique (lane_pair_id, charge_code_id, coalesce(uom, ''), coalesce(currency, ''))
 */
describe('Rate Card Charge Uniqueness with UOM and Currency (RC-24)', () => {
  describe('groupRateCardData preserves distinct (code, uom) combinations', () => {
    it('should allow same charge code with different UOMs', () => {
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
        'ORG Currency': 'USD',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows);

      expect(result.length).toBe(1);
      const lane = result[0].lanes[0];

      const containerHaulage = lane.charges.find((c: any) => c.chargeCode === '1024');
      expect(containerHaulage).toBeDefined();
      expect(containerHaulage?.uom).toBe('per container');
    });

    it('should preserve different UOMs when charges have same charge code in different segments', () => {
      // Same charge code family with different segment classifications and UOMs
      // are treated as distinct charges per the new dedupe key.
      const segmentMap = new Map([
        ['1014', 'ORG'],
        ['3014', 'DEST'],
      ]);

      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '1014': '125',
        '_chargeName_1014': 'Handling Fee - Origin',
        '_chargeUOM_1014': 'per container',
        '_resolvedCurrency_1014': 'USD',
        '3014': '75',
        '_chargeName_3014': 'Handling Fee - Destination',
        '_chargeUOM_3014': 'per shipment',
        '_resolvedCurrency_3014': 'EUR',
        'Currency': 'USD'
      }] as any[];

      const result = groupRateCardData(rows, segmentMap);
      const lane = result[0].lanes[0];

      const originCharge = lane.charges.find((c: any) => c.chargeCode === '1014');
      const destCharge = lane.charges.find((c: any) => c.chargeCode === '3014');

      expect(originCharge?.uom).toBe('per container');
      expect(originCharge?.type).toBe('origin');

      expect(destCharge?.uom).toBe('per shipment');
      expect(destCharge?.type).toBe('destination');
    });
  });

  describe('RC-24 rule 1: sum true duplicates (same code + uom + currency)', () => {
    it('should sum two occurrences of the same charge code + uom + currency on a single lane via _chargesArray', () => {
      // Simulated parsed row with two same-currency same-UoM entries for code 401450.
      // Per RC-24 rule 1 (and the store-summing analogy): 615 + 200 = 815, not a drop.
      const rows = [{
        'Supplier Code': 'LOVISA',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'AUSYD',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '_chargesArray': [
          { chargeCode: '401450', chargeName: 'Cargo Management', uom: 'per container', amount: '615', resolvedCurrency: 'CNY' },
          { chargeCode: '401450', chargeName: 'Cargo Management Extra', uom: 'per container', amount: '200', resolvedCurrency: 'CNY' },
        ],
        'Currency': 'CNY',
      }] as any[];

      const result = groupRateCardData(rows);
      const rateCard = result[0];
      const lane = rateCard.lanes[0];

      // Exactly one merged charge for (401450, per container, CNY)
      const matching = lane.charges.filter((c: any) =>
        c.chargeCode === '401450' && c.uom === 'per container' && c.currency === 'CNY'
      );
      expect(matching.length).toBe(1);
      expect(matching[0]!.amount).toBe(815);

      // Sum-merge is surfaced on the parsed rate card for UI rendering
      expect(rateCard.summedDuplicates).toBeDefined();
      expect(rateCard.summedDuplicates!.length).toBe(1);
      const sumRecord = rateCard.summedDuplicates![0]!;
      expect(sumRecord.chargeCode).toBe('401450');
      expect(sumRecord.uom).toBe('per container');
      expect(sumRecord.currency).toBe('CNY');
      expect(sumRecord.occurrences).toEqual([615, 200]);
      expect(sumRecord.total).toBe(815);
      expect(sumRecord.laneOrigin).toBe('CNSHA');
      expect(sumRecord.laneDestination).toBe('AUSYD');
    });

    it('should sum three or more occurrences into a single charge line with full occurrences array', () => {
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'USLAX',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '_chargesArray': [
          { chargeCode: '2023', chargeName: 'Documentation', uom: 'per shipment', amount: '10', resolvedCurrency: 'USD' },
          { chargeCode: '2023', chargeName: 'Documentation', uom: 'per shipment', amount: '20', resolvedCurrency: 'USD' },
          { chargeCode: '2023', chargeName: 'Documentation', uom: 'per shipment', amount: '30', resolvedCurrency: 'USD' },
        ],
        'Currency': 'USD',
      }] as any[];

      const result = groupRateCardData(rows);
      const rateCard = result[0];
      const lane = rateCard.lanes[0];

      const docCharge = lane.charges.find((c: any) => c.chargeCode === '2023');
      expect(docCharge?.amount).toBe(60);

      const sumRecord = rateCard.summedDuplicates![0]!;
      expect(sumRecord.occurrences).toEqual([10, 20, 30]);
      expect(sumRecord.total).toBe(60);
    });
  });

  describe('RC-24 rule 2: preserve multi-currency entries as distinct rows', () => {
    it('should keep same charge code + uom in different currencies as TWO charge lines', () => {
      // This is the exact Lovisa case: charge 401450 in ORG (CNY) and PTP (USD)
      // blocks with the same UoM. Under PR #167 the USD entry was silently
      // dropped; under RC-24 both are preserved.
      const rows = [{
        'Supplier Code': 'LOVISA',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'AUSYD',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '_chargesArray': [
          { chargeCode: '401450', chargeName: 'Cargo Management', uom: 'per container', amount: '615', resolvedCurrency: 'CNY' },
          { chargeCode: '401450', chargeName: 'Cargo Management Fee', uom: 'per container', amount: '205', resolvedCurrency: 'USD' },
        ],
        'Currency': 'AUD',
      }] as any[];

      const result = groupRateCardData(rows);
      const rateCard = result[0];
      const lane = rateCard.lanes[0];

      const matching = lane.charges.filter((c: any) =>
        c.chargeCode === '401450' && c.uom === 'per container'
      );
      expect(matching.length).toBe(2);

      const cnyEntry = matching.find((c: any) => c.currency === 'CNY');
      const usdEntry = matching.find((c: any) => c.currency === 'USD');

      expect(cnyEntry?.amount).toBe(615);
      expect(usdEntry?.amount).toBe(205);

      // Multi-currency entries are NOT a sum-merge event — nothing to surface
      expect(rateCard.summedDuplicates?.length ?? 0).toBe(0);
    });

    it('should combine both rules when three occurrences span two currencies', () => {
      // Two occurrences in CNY (should sum) + one in USD (should be distinct)
      const rows = [{
        'Supplier Code': 'TEST001',
        'Port of Loading': 'CNSHA',
        'Port of Discharge': 'AUSYD',
        'Container Type': '40HC',
        'Valid From': '01-Aug-25',
        'Valid To': '31-Dec-25',
        '_chargesArray': [
          { chargeCode: '401450', chargeName: 'Cargo Management', uom: 'per container', amount: '500', resolvedCurrency: 'CNY' },
          { chargeCode: '401450', chargeName: 'Cargo Management extra', uom: 'per container', amount: '115', resolvedCurrency: 'CNY' },
          { chargeCode: '401450', chargeName: 'Cargo Management USD', uom: 'per container', amount: '205', resolvedCurrency: 'USD' },
        ],
        'Currency': 'AUD',
      }] as any[];

      const result = groupRateCardData(rows);
      const rateCard = result[0];
      const lane = rateCard.lanes[0];

      const cnyEntry = lane.charges.find((c: any) =>
        c.chargeCode === '401450' && c.currency === 'CNY'
      );
      const usdEntry = lane.charges.find((c: any) =>
        c.chargeCode === '401450' && c.currency === 'USD'
      );

      // CNY pair summed
      expect(cnyEntry?.amount).toBe(615);
      // USD preserved untouched
      expect(usdEntry?.amount).toBe(205);

      // Exactly one sum-merge record (for the CNY pair only)
      expect(rateCard.summedDuplicates?.length).toBe(1);
      expect(rateCard.summedDuplicates![0]!.currency).toBe('CNY');
      expect(rateCard.summedDuplicates![0]!.occurrences).toEqual([500, 115]);
    });
  });

  describe('CSV parsing preserves UOM metadata for duplicate charge code handling', () => {
    it('should parse CSV with same charge code in multiple columns with different UOMs', () => {
      // In DPWorld format, the same charge code can appear in multiple columns
      // Each column has its own UOM in row 2
      // This test verifies the parsing structure supports this pattern

      // Note: Due to JavaScript object key limitations, when we parse a row
      // with duplicate charge codes, only the last one is kept.
      // The solution is to handle this at the CSV column level, not the row object level.

      const csvContent = `,,,,,,,,,,,,,,,,,,,,ORG Currency,1014,1014,1014
,,,,,,,,,,,,,,,,,,,,,Per Container,Per BL,Per CBM
Forwarder,Supplier Code,Import Country Region,Origin Country,Supplier Name,Incoterm,Origin Location,Port of Loading,Port of Discharge,Delivery Location,SHIPMENT MODE,Container Type,2025 Volume,Weekly Allocation,Direct or TX,Shipping Line,Agreement,Transit time,D&D Origin,D&D Destination,ORG Currency,Customs A,Customs B,Customs C
,SUPP001,US,CN,Test,CIF,CNKNS,CNSHA,USLAX,UNECE,FCL,40HC,5,NA,,TEST,,35,7,7,USD,125,50,10`;

      const rows = parseCSVContent(csvContent);

      // Due to duplicate keys in the row object, only the last 1014 value is kept
      // The UOM metadata is also affected
      expect(rows.length).toBe(1);

      // The current implementation will only have the last occurrence of 1014
      // This is a known limitation that needs to be addressed in the CSV parsing
      // For now, we verify the structure is correct
      expect((rows[0] as any)['1014']).toBeDefined();
    });
  });

  describe('RC-24 composite key concepts', () => {
    it('should treat (code, uom, currency) as the uniqueness key', () => {
      const key = (code: string, uom: string, currency: string) => `${code}_${uom}_${currency}`;

      // Same code, same uom, different currency → different keys → BOTH ALLOWED as rows
      const cny = key('401450', 'per container', 'CNY');
      const usd = key('401450', 'per container', 'USD');
      expect(cny).not.toBe(usd);

      // Same code, different uom, same currency → different keys → BOTH ALLOWED
      const perContainer = key('1014', 'per container', 'USD');
      const perShipment = key('1014', 'per shipment', 'USD');
      expect(perContainer).not.toBe(perShipment);

      // Same code, same uom, same currency → same key → SUMMED (RC-24 rule 1)
      const first = key('2023', 'per shipment', 'USD');
      const second = key('2023', 'per shipment', 'USD');
      expect(first).toBe(second);
    });

    it('should treat "Other" (9999) as exempt from the unique constraint', () => {
      // Per migration 20260115011716 and carried forward in RC-24's migration,
      // charge code 9999 can appear multiple times on the same lane with the
      // same (uom, currency). Uniqueness for Other is handled separately by
      // description + UOM at the application layer.
      const createOtherChargeKey = (description: string, uom: string): string => {
        return `9999_${description}_${uom}`;
      };

      const key1 = createOtherChargeKey('Misc Fee A', 'per container');
      const key2 = createOtherChargeKey('Misc Fee B', 'per container');
      expect(key1).not.toBe(key2);

      const key3 = createOtherChargeKey('Misc Fee A', 'per shipment');
      expect(key1).not.toBe(key3);

      const key4 = createOtherChargeKey('Misc Fee A', 'per container');
      expect(key1).toBe(key4);
    });
  });
});
