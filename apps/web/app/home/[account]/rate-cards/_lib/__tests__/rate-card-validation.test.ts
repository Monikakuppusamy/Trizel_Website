/**
 * Tests for Rate Card Validation Service
 *
 * Tests validation of:
 * - UN/LOCODE port codes
 * - Carrier codes
 * - Currency codes
 * - Incoterms
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isValidUNLOCODEFormat,
  isValidCurrencyFormat,
  isValidIncotermFormat,
  validateRateCardFormats,
  validateRateCardData,
  ValidationResult,
  ParsedRateCardForValidation
} from '../rate-card-validation';

// Mock Supabase client
const createMockSupabase = (mockData: {
  ports?: string[];
  carriers?: string[];
  currencies?: string[];
  incoterms?: string[];
}) => {
  const mockSelect = vi.fn().mockReturnThis();
  const mockEq = vi.fn().mockReturnThis();
  const mockOr = vi.fn().mockReturnThis();
  const mockMaybeSingle = vi.fn();

  return {
    from: vi.fn().mockImplementation((table: string) => {
      return {
        select: mockSelect.mockReturnValue({
          eq: mockEq.mockImplementation((field: string, value: string) => {
            return {
              maybeSingle: mockMaybeSingle.mockImplementation(async () => {
                if (table === 'unlocode_locations') {
                  const exists = mockData.ports?.includes(value.toUpperCase()) ?? false;
                  return { data: exists ? { id: 'test-id' } : null, error: null };
                }
                if (table === 'currencies') {
                  const exists = mockData.currencies?.includes(value.toUpperCase()) ?? false;
                  return { data: exists ? { id: 'test-id' } : null, error: null };
                }
                if (table === 'inco_terms') {
                  const exists = mockData.incoterms?.includes(value.toUpperCase()) ?? false;
                  return { data: exists ? { id: 'test-id' } : null, error: null };
                }
                return { data: null, error: null };
              })
            };
          }),
          or: mockOr.mockImplementation(() => {
            return {
              maybeSingle: mockMaybeSingle.mockImplementation(async () => {
                // For carriers table
                if (table === 'carriers') {
                  // Default behavior - no carriers found
                  return { data: null, error: null };
                }
                return { data: null, error: null };
              })
            };
          })
        })
      };
    })
  } as any;
};

describe('UN/LOCODE Format Validation', () => {
  it('should accept valid UN/LOCODE format (CNSHA)', () => {
    expect(isValidUNLOCODEFormat('CNSHA')).toBe(true);
    expect(isValidUNLOCODEFormat('USNYC')).toBe(true);
    expect(isValidUNLOCODEFormat('SGSIN')).toBe(true);
    expect(isValidUNLOCODEFormat('AEJEA')).toBe(true);
  });

  it('should accept UN/LOCODE with numbers in location part', () => {
    expect(isValidUNLOCODEFormat('CN2XZ')).toBe(true);
    expect(isValidUNLOCODEFormat('US4NY')).toBe(true);
  });

  it('should reject invalid UN/LOCODE format', () => {
    // Too short
    expect(isValidUNLOCODEFormat('CNSH')).toBe(false);
    // Too long
    expect(isValidUNLOCODEFormat('CNSHAA')).toBe(false);
    // Numbers in country code
    expect(isValidUNLOCODEFormat('C1SHA')).toBe(false);
    // Lowercase (before normalization)
    expect(isValidUNLOCODEFormat('cnsha')).toBe(true); // Should be normalized
    // Invalid characters
    expect(isValidUNLOCODEFormat('CN-HA')).toBe(false);
    // Common typo: CNKNS vs CNCZN
    expect(isValidUNLOCODEFormat('CNKNS')).toBe(true); // Valid format, but may not exist
  });

  it('should accept empty/null values for optional fields', () => {
    expect(isValidUNLOCODEFormat('')).toBe(true);
    expect(isValidUNLOCODEFormat(null as any)).toBe(true);
    expect(isValidUNLOCODEFormat(undefined as any)).toBe(true);
  });
});

describe('Currency Format Validation', () => {
  it('should accept valid currency codes', () => {
    expect(isValidCurrencyFormat('USD')).toBe(true);
    expect(isValidCurrencyFormat('EUR')).toBe(true);
    expect(isValidCurrencyFormat('GBP')).toBe(true);
    expect(isValidCurrencyFormat('CNY')).toBe(true);
    expect(isValidCurrencyFormat('AED')).toBe(true);
  });

  it('should reject invalid currency codes', () => {
    expect(isValidCurrencyFormat('US')).toBe(false);
    expect(isValidCurrencyFormat('USDD')).toBe(false);
    expect(isValidCurrencyFormat('123')).toBe(false);
    expect(isValidCurrencyFormat('U$D')).toBe(false);
  });

  it('should handle case insensitivity', () => {
    expect(isValidCurrencyFormat('usd')).toBe(true);
    expect(isValidCurrencyFormat('Usd')).toBe(true);
  });

  it('should accept empty values', () => {
    expect(isValidCurrencyFormat('')).toBe(true);
    expect(isValidCurrencyFormat(null as any)).toBe(true);
  });
});

describe('Incoterm Format Validation', () => {
  it('should accept valid incoterms', () => {
    expect(isValidIncotermFormat('FOB')).toBe(true);
    expect(isValidIncotermFormat('CIF')).toBe(true);
    expect(isValidIncotermFormat('EXW')).toBe(true);
    expect(isValidIncotermFormat('DDP')).toBe(true);
    expect(isValidIncotermFormat('DAP')).toBe(true);
  });

  it('should reject invalid incoterms', () => {
    expect(isValidIncotermFormat('FO')).toBe(false);
    expect(isValidIncotermFormat('FOBB')).toBe(false);
    expect(isValidIncotermFormat('123')).toBe(false);
  });

  it('should accept empty values', () => {
    expect(isValidIncotermFormat('')).toBe(true);
  });
});

describe('Format-Only Validation (No Database)', () => {
  it('should detect invalid port code format', () => {
    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      lanes: [{
        originPort: 'CNKNS', // Valid format but might not exist
        destinationPort: 'INVALID_PORT', // Invalid format
      }]
    }];

    const result = validateRateCardFormats(testData);

    expect(result.isValid).toBe(false);
    expect(result.hasBlockingErrors).toBe(true);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]!.field).toBe('destinationPort');
    expect(result.errors[0]!.value).toBe('INVALID_PORT');
  });

  it('should pass valid format data', () => {
    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      currency: 'USD',
      lanes: [{
        originPort: 'CNSHA',
        destinationPort: 'USNYC',
        incoterm: 'FOB',
        currency: 'USD'
      }]
    }];

    const result = validateRateCardFormats(testData);

    expect(result.isValid).toBe(true);
    expect(result.hasBlockingErrors).toBe(false);
    expect(result.errors.length).toBe(0);
  });

  it('should detect invalid currency format', () => {
    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      currency: 'XYZ123', // Invalid format
      lanes: [{
        originPort: 'CNSHA',
        destinationPort: 'USNYC'
      }]
    }];

    const result = validateRateCardFormats(testData);

    expect(result.isValid).toBe(false);
    expect(result.errors.some(e => e.field === 'currency')).toBe(true);
  });

  it('should report error counts by type', () => {
    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      lanes: [
        {
          originPort: 'BAD_PORT1', // Invalid format
          destinationPort: 'USNYC'
        },
        {
          originPort: 'BAD_PORT2', // Invalid format
          destinationPort: 'BAD_PORT3' // Invalid format
        }
      ]
    }];

    const result = validateRateCardFormats(testData);

    expect(result.summary.errorsByType['port_format']).toBe(3);
    expect(result.summary.rowsWithErrors).toBe(2);
  });
});

describe('Full Validation with Database', () => {
  it('should warn when port not found in database', async () => {
    const mockSupabase = createMockSupabase({
      ports: ['CNSHA', 'USNYC'], // CNKNS not in list
      currencies: ['USD', 'EUR'],
      incoterms: ['FOB', 'CIF']
    });

    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      lanes: [{
        originPort: 'CNKNS', // Valid format but not in database
        destinationPort: 'USNYC' // Valid and in database
      }]
    }];

    const result = await validateRateCardData(testData, mockSupabase);

    // Port not found should be a warning (non-blocking)
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.some(w =>
      w.field === 'originPort' &&
      w.message.includes('not found')
    )).toBe(true);
  });

  it('should detect invalid currency not in database', async () => {
    const mockSupabase = createMockSupabase({
      ports: ['CNSHA', 'USNYC'],
      currencies: ['USD', 'EUR'], // XYZ not in list
      incoterms: ['FOB']
    });

    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      currency: 'XYZ', // Valid format but not in database
      lanes: [{
        originPort: 'CNSHA',
        destinationPort: 'USNYC'
      }]
    }];

    const result = await validateRateCardData(testData, mockSupabase);

    expect(result.errors.some(e =>
      e.field === 'currency' &&
      e.message.includes('not found')
    )).toBe(true);
  });

  it('should warn when carrier not found', async () => {
    const mockSupabase = createMockSupabase({
      ports: ['CNSHA', 'USNYC'],
      currencies: ['USD'],
      carriers: [], // No carriers
      incoterms: ['FOB']
    });

    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      lanes: [{
        originPort: 'CNSHA',
        destinationPort: 'USNYC',
        shippingLine: 'UNKNOWNCARRIER'
      }]
    }];

    const result = await validateRateCardData(testData, mockSupabase);

    // Carrier not found should be a warning (will be created)
    expect(result.warnings.some(w =>
      w.field === 'shippingLine' &&
      w.message.includes('will be created')
    )).toBe(true);
  });

  it('should handle multiple carriers separated by /', async () => {
    const mockSupabase = createMockSupabase({
      ports: ['CNSHA', 'USNYC'],
      currencies: ['USD'],
      carriers: [], // No carriers
      incoterms: ['FOB']
    });

    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      lanes: [{
        originPort: 'CNSHA',
        destinationPort: 'USNYC',
        shippingLine: 'CARRIER1/CARRIER2/CARRIER3' // Multiple carriers
      }]
    }];

    const result = await validateRateCardData(testData, mockSupabase);

    // Should have warnings for each carrier
    const carrierWarnings = result.warnings.filter(w => w.field === 'shippingLine');
    expect(carrierWarnings.length).toBe(3);
  });
});

describe('Needs Review Flag Functionality', () => {
  it('should indicate hasBlockingErrors for format errors', () => {
    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      lanes: [{
        originPort: 'INVALID_FORMAT', // Format error
        destinationPort: 'USNYC'
      }]
    }];

    const result = validateRateCardFormats(testData);

    expect(result.hasBlockingErrors).toBe(true);
  });

  it('should not block for database lookup failures (warnings only)', async () => {
    const mockSupabase = createMockSupabase({
      ports: [], // No ports in DB
      currencies: ['USD'],
      incoterms: ['FOB']
    });

    const testData: ParsedRateCardForValidation[] = [{
      rateCardName: 'Test Rate Card',
      lanes: [{
        originPort: 'CNSHA', // Valid format but not in DB
        destinationPort: 'USNYC' // Valid format but not in DB
      }]
    }];

    const result = await validateRateCardData(testData, mockSupabase);

    // Format is valid, so no blocking errors
    // Only warnings for DB lookup failures
    expect(result.errors.length).toBe(0);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.hasBlockingErrors).toBe(false);
  });
});
