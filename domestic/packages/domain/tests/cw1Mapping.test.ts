import { describe, it, expect } from 'vitest';
import { ConfigService, InvalidConfigValueError } from '../src/configService.js';
import { FIN_CONFIG_KEYS, FIN_KEYS } from '../src/finConfig.js';
import {
  UnmappedChargeCodesError, ChargeMappingSchema, LedgerMappingSchema, CW1_MAPPING_WRITE_PERMISSION, CW1_MAPPING_ENFORCED_KEY,
} from '../src/cw1Mapping.js';

const ACC = '00000000-0000-4000-8000-000000000213';
const svcWith = (rows: ReadonlyArray<{ key: string; value: unknown }>) => new ConfigService(async () => rows, FIN_CONFIG_KEYS);

describe('TRZ-213 · the CargoWise One mapping', () => {
  it('says why an invoice is refused: the codes and the tax case, in the same words as the dom183 trigger', () => {
    const one = new UnmappedChargeCodesError('invoice', ['FREIGHT'], 'igst');
    expect(one.message).toContain('This invoice cannot be finalised: charge code FREIGHT has no CargoWise One mapping for IGST (other state) tax.');
    const two = new UnmappedChargeCodesError('credit note', ['HANDLING', 'PACKING'], 'cgst_sgst');
    expect(two.message).toContain('This credit note cannot be finalised: charge codes HANDLING, PACKING have no CargoWise One mapping for CGST and SGST (same state) tax.');
  });

  it('is written under reference_data.manage, the permission of the charge-code catalogue it maps', () => {
    expect(CW1_MAPPING_WRITE_PERMISSION).toBe('reference_data.manage');
  });

  it('accepts a partial mapping row (a blank is "not yet agreed") and refuses an unknown side or ledger item', () => {
    expect(ChargeMappingSchema.parse({ accountId: ACC, side: 'sell', trizelCode: 'FREIGHT' }).cw1ChargeCode).toBeUndefined();
    expect(() => ChargeMappingSchema.parse({ accountId: ACC, side: 'both', trizelCode: 'FREIGHT' })).toThrow();
    expect(LedgerMappingSchema.parse({ accountId: ACC, item: 'receivable', cw1Ledger: '1200' }).item).toBe('receivable');
    expect(() => LedgerMappingSchema.parse({ accountId: ACC, item: 'suspense' })).toThrow();
  });

  it('takes a Trizel code in upper case only, as dom011 and the dom183 table check do', () => {
    expect(ChargeMappingSchema.parse({ accountId: ACC, side: 'sell', trizelCode: 'FREIGHT' }).trizelCode).toBe('FREIGHT');
    expect(() => ChargeMappingSchema.parse({ accountId: ACC, side: 'sell', trizelCode: 'Freight' })).toThrow(/upper case/);
    expect(() => ChargeMappingSchema.parse({ accountId: ACC, side: 'sell', trizelCode: 'freight' })).toThrow(/upper case/);
  });

  it('ships the guard switched off, and the switch takes only true or false', async () => {
    expect(FIN_KEYS.cw1MappingEnforced).toBe(CW1_MAPPING_ENFORCED_KEY);
    expect(await svcWith([]).get<boolean>(CW1_MAPPING_ENFORCED_KEY, { accountId: ACC })).toBe(false);
    expect(await svcWith([{ key: CW1_MAPPING_ENFORCED_KEY, value: true }]).get<boolean>(CW1_MAPPING_ENFORCED_KEY, { accountId: ACC })).toBe(true);
    await expect(svcWith([{ key: CW1_MAPPING_ENFORCED_KEY, value: 'yes' }]).get<boolean>(CW1_MAPPING_ENFORCED_KEY, { accountId: ACC }))
      .rejects.toBeInstanceOf(InvalidConfigValueError);
  });
});
