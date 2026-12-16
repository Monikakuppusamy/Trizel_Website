import { describe, expect, it, vi } from 'vitest';

/**
 * Tests that the rate card export (CSV and the row data shared with XLSX)
 * matches the upload template layout (public/templates/rate_card_template.csv)
 * closely enough that a re-uploaded export round-trips through the real
 * upload parser (rate-card-upload.ts). The upload parser hardcodes a 20
 * leading-column boundary (`chargeCodeStartIndex = 20`) before the
 * charge/currency section, so header order and count matter, not just names.
 */

// getVendorInfo/getCountryFromLocation only touch Supabase when the rate
// card has vendor IDs set or when a location code lookup succeeds; leaving
// those unset in the fixture lets the exporter fall back to defaults without
// needing to mock a full query-builder chain.
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    }),
  }),
}));

const fakeRateCard = {
  id: 'rc-1',
  account_id: 'acc-1',
  rate_card_id: 'RC-TEST-1',
  base_currency: 'AUD',
  is_active: true,
  agreement_type: 'spot_rate',
  effective_from: '2026-01-01',
  effective_to: '2026-12-31',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  carrier: { carrier_code: 'MSC' },
  lane_pairs: [
    {
      id: 'lp-1',
      origin_location_code: 'CNSHA',
      port_of_loading_code: 'CNSHA',
      port_of_discharge_code: 'AUMEL',
      delivery_location_code: 'AUMEL',
      incoterm: { incoterm_code: 'FOB' },
      carrier: { carrier_code: 'MSC' },
      container_type: { container_type: 'HC' },
      container_size: { container_size: '40FT' },
      transit_time_days: 25,
      demurrage_origin_days: 7,
      detention_origin_days: 7,
      demurrage_destination_days: 7,
      detention_destination_days: 7,
      effective_from: '2026-01-01',
      effective_to: '2026-12-31',
      charges: [
        {
          id: 'c-1',
          charge_segment: 'ORG',
          charge_code: { charge_code: '1024', charge_name: 'Container Haulage' },
          charge_amount: 100,
          charge_currency: 'AUD',
          uom: 'per container',
        },
        {
          id: 'c-2',
          charge_segment: 'PTP',
          charge_code: { charge_code: '2003', charge_name: 'Ocean Freight' },
          charge_amount: 2500,
          charge_currency: 'AUD',
        },
        {
          id: 'c-3',
          charge_segment: 'DEST',
          charge_code: { charge_code: '3009', charge_name: 'Destination Documentation Fee' },
          charge_amount: 100,
          charge_currency: 'AUD',
        },
      ],
    },
  ],
};

vi.mock('../rate-card-actions', () => ({
  getRateCardById: vi.fn().mockResolvedValue({ rate_card: fakeRateCard }),
}));

describe('rate card export matches the upload template layout', () => {
  it('keeps exactly 20 base columns before the charge/currency section', async () => {
    const { buildStandardExportRows } = await import('../rate-card-export-standard-format');
    const rows = await buildStandardExportRows('rc-1', 'acc-1');

    const headerRow = rows[2]!; // row 0: charge codes, row 1: UOM, row 2: headers
    expect(headerRow.slice(0, 20)).toEqual([
      'Forwarder',
      'Supplier Code',
      'Import Country Region',
      'Origin Country',
      'Supplier Name',
      'Incoterm',
      'Origin Location',
      'Port of Loading',
      'Port of Discharge',
      'Delivery Location',
      'SHIPMENT MODE',
      'Container Type',
      'Yearly Volume',
      'Weekly Allocation',
      'Direct or TX (via...)',
      'Shipping Line',
      'Agreement',
      'Transit time\n(Days)',
      'D&D Origin',
      'D&D Destination',
    ]);

    // Currency header precedes its segment's charges (matches the upload
    // template, e.g. "ORG Currency" sits before "Container Haulage").
    expect(headerRow[20]).toBe('ORG Currency');
    expect(headerRow[21]).toBe('Container Haulage');
    expect(headerRow[22]).toBe('PTP Currency');
    expect(headerRow[23]).toBe('Ocean Freight');
    expect(headerRow[24]).toBe('Destination Charge Currency');
    expect(headerRow[25]).toBe('Destination Documentation Fee');
    expect(headerRow[26]).toBe('Valid From');
    expect(headerRow[27]).toBe('Valid To');
  });

  it('round-trips through the real upload parser (parseCSVContent)', async () => {
    const { exportRateCardToStandardCSV } = await import('../rate-card-export-standard-format');
    const { parseCSVContent } = await import('../../rate-card-upload');

    const csv = await exportRateCardToStandardCSV('rc-1', 'acc-1');
    const parsedRows = parseCSVContent(csv);

    expect(parsedRows).toHaveLength(1);
    const row = parsedRows[0] as unknown as Record<string, string>;

    // Essential fields the upload parser requires (rate-card-upload.ts:651)
    expect(row['Port of Loading']).toBe('CNSHA');
    expect(row['Port of Discharge']).toBe('AUMEL');
    expect(row['Container Type']).toBeTruthy();

    // Other fields looked up by exact header name
    expect(row['Incoterm']).toBe('FOB');
    expect(row['Shipping Line']).toBe('MSC');
    expect(row['Origin Country']).toBeTruthy();
    expect(row['Import Country Region']).toBeTruthy();

    // Charge amounts should be recoverable by their charge code column
    expect(row['1024']).toBe('100.00');
    expect(row['2003']).toBe('2500.00');
    expect(row['3009']).toBe('100.00');
  });
});
