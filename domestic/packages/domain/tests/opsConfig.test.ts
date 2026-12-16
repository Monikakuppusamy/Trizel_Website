import { describe, it, expect } from 'vitest';
import { ConfigService, InvalidConfigValueError, MissingConfigValueError, type TenantConfigRow } from '../src/configService.js';
import {
  OPS_CONFIG_KEYS, LR_NUMBER_FORMAT_KEY, LR_NUMBER_FORMAT_DEFAULT, WEIGHT_VARIANCE_PCT_KEY,
  POD_PENDING_HOURS_KEY, BOOKING_WAITING_HOURS_KEY, parseLrNumberFormat, formatLrNumber,
  JOB_NUMBER_FORMAT_KEY, JOB_NUMBER_FORMAT_DEFAULT, parseJobNumberFormat, formatJobNumber,
} from '../src/opsConfig.js';

const ACC = 'acc-broekman';
const svcWith = (rows: ReadonlyArray<TenantConfigRow>) => new ConfigService(async () => rows, OPS_CONFIG_KEYS);

describe('ASM-10 · LR number format (docs/14)', () => {
  it('formats the tenant-neutral default exactly like public.format_lr_number, and carries no house prefix', () => {
    expect(formatLrNumber(LR_NUMBER_FORMAT_DEFAULT, { branch: 'MAA', yy: '26', seq: 7 })).toBe('MAA/26/000007');
    expect(formatLrNumber(LR_NUMBER_FORMAT_DEFAULT, { branch: 'DEL', yy: '26', seq: 1004 })).toBe('DEL/26/001004');
    // Migration 096. The default was 'BLIS/{branch}/{yy}/{seq6}', which is Broekman's own series.
    // This assertion is the thing that stops a client prefix walking back into a product default.
    expect(LR_NUMBER_FORMAT_DEFAULT).not.toMatch(/BLIS/);
  });
  it('supports an unpadded {seq} and literal prefixes, and leaves unknown braces alone', () => {
    expect(formatLrNumber('BRK-{branch}-{seq}', { branch: 'MAA', yy: '26', seq: 12 })).toBe('BRK-MAA-12');
    expect(formatLrNumber('{x}/{seq6}', { branch: 'MAA', yy: '26', seq: 1 })).toBe('{x}/000001');
  });
  it('rejects a format with no sequence placeholder or an empty string', () => {
    expect(() => parseLrNumberFormat('BLIS/{branch}/{yy}')).toThrow(InvalidConfigValueError);
    expect(() => parseLrNumberFormat('')).toThrow(InvalidConfigValueError);
    expect(() => parseLrNumberFormat(42)).toThrow(InvalidConfigValueError);
    expect(parseLrNumberFormat('X-{seq}')).toBe('X-{seq}');
  });
  it('is a required value for the tenant: no stored row means no number, never the registry default', async () => {
    await expect(svcWith([]).getRequired<string>(LR_NUMBER_FORMAT_KEY, { accountId: ACC })).rejects.toBeInstanceOf(MissingConfigValueError);
    expect(await svcWith([{ key: LR_NUMBER_FORMAT_KEY, value: 'BLIS/{branch}/{yy}/{seq6}' }]).getRequired<string>(LR_NUMBER_FORMAT_KEY, { accountId: ACC }))
      .toBe('BLIS/{branch}/{yy}/{seq6}');
  });
});

describe('TRZ-271 · job number format (1A-LR-023, OQ-018)', () => {
  it('formats the agreed placeholder exactly like public.format_job_number (dom139)', () => {
    expect(JOB_NUMBER_FORMAT_DEFAULT).toBe('JOB/{yy}/{seq6}');
    expect(formatJobNumber(JOB_NUMBER_FORMAT_DEFAULT, { yy: '26', seq: 1 })).toBe('JOB/26/000001');
    expect(formatJobNumber(JOB_NUMBER_FORMAT_DEFAULT, { yy: '27', seq: 1234567 })).toBe('JOB/27/1234567');
    expect(formatJobNumber('BRK-{yy}-{seq}', { yy: '26', seq: 2 })).toBe('BRK-26-2');
  });
  it('rejects a format with no sequence placeholder, an empty string or a non-string', () => {
    expect(() => parseJobNumberFormat('JOB/{yy}')).toThrow(InvalidConfigValueError);
    expect(() => parseJobNumberFormat('')).toThrow(InvalidConfigValueError);
    expect(() => parseJobNumberFormat(7)).toThrow(InvalidConfigValueError);
    expect(parseJobNumberFormat('J-{seq6}')).toBe('J-{seq6}');
  });
  it('has a working default: the database numbers every master, so an unconfigured tenant reads the same default it is numbered by', async () => {
    expect(await svcWith([]).get<string>(JOB_NUMBER_FORMAT_KEY, { accountId: ACC })).toBe(JOB_NUMBER_FORMAT_DEFAULT);
    expect(await svcWith([{ key: JOB_NUMBER_FORMAT_KEY, value: 'BRK-{yy}-{seq}' }]).get<string>(JOB_NUMBER_FORMAT_KEY, { accountId: ACC })).toBe('BRK-{yy}-{seq}');
    await expect(svcWith([{ key: JOB_NUMBER_FORMAT_KEY, value: 'NOSEQ' }]).get<string>(JOB_NUMBER_FORMAT_KEY, { accountId: ACC })).rejects.toBeInstanceOf(InvalidConfigValueError);
  });
});

describe('ops board exception thresholds are tenant configuration', () => {
  it('registers with the documented defaults', async () => {
    const svc = svcWith([]);
    expect(await svc.get<number>(WEIGHT_VARIANCE_PCT_KEY, { accountId: ACC })).toBe(5);
    expect(await svc.get<number>(POD_PENDING_HOURS_KEY, { accountId: ACC })).toBe(48);
    expect(await svc.get<number>(BOOKING_WAITING_HOURS_KEY, { accountId: ACC })).toBe(4);
    expect(svc.registeredKeys()).toEqual(expect.arrayContaining([LR_NUMBER_FORMAT_KEY, WEIGHT_VARIANCE_PCT_KEY, POD_PENDING_HOURS_KEY, BOOKING_WAITING_HOURS_KEY]));
  });
  it('reads the stored tenant value and refuses nonsense', async () => {
    expect(await svcWith([{ key: WEIGHT_VARIANCE_PCT_KEY, value: 12.5 }]).get<number>(WEIGHT_VARIANCE_PCT_KEY, { accountId: ACC })).toBe(12.5);
    await expect(svcWith([{ key: WEIGHT_VARIANCE_PCT_KEY, value: 150 }]).get<number>(WEIGHT_VARIANCE_PCT_KEY, { accountId: ACC })).rejects.toBeInstanceOf(InvalidConfigValueError);
    await expect(svcWith([{ key: POD_PENDING_HOURS_KEY, value: -1 }]).get<number>(POD_PENDING_HOURS_KEY, { accountId: ACC })).rejects.toBeInstanceOf(InvalidConfigValueError);
    await expect(svcWith([{ key: BOOKING_WAITING_HOURS_KEY, value: 'soon' }]).get<number>(BOOKING_WAITING_HOURS_KEY, { accountId: ACC })).rejects.toBeInstanceOf(InvalidConfigValueError);
  });
});
