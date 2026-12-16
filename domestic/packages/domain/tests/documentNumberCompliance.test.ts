/**
 * GST (CGST Rule 46(b)) and the e-invoice portal allow an invoice or credit-note number of at most SIXTEEN characters, from letters,
 * digits, "/" and "-", unique per financial year, and the portal rejects one starting with 0, "/" or "-". Broekman's seeded series
 * BLIS/INV/{fy}/{seq5} rendered 20 characters, the other demo tenant's 19, and nothing checked. Two guards now:
 *
 *   WRITE  finConfig's parse for invoice.number_format and credit_note.number_format refuses a format whose longest rendering breaks
 *          the rule (the Settings route runs `parse` before it stores anything).
 *   ISSUE  assertIssuableNumber refuses to assign a number that breaks it, e.g. a {seq5} pad that has grown past its width.
 *
 * READS must not break: a tenant that stored an older, longer format still loads (parseStored), because making an existing tenant's
 * settings unreadable would take its whole billing down for a rule it never saw.
 *
 * Also pinned here: the receivables flag (OQ-061) is registered, defaults to true and lands in the Finance group.
 */
import { describe, it, expect } from 'vitest';
import { FIN_CONFIG_KEYS, FIN_KEYS, financeConfig } from '../src/finConfig';
import { ConfigService, InvalidConfigValueError } from '../src/configService';
import { settingsRegistry, tenantSettingsConfig } from '../src/settingsConfig';
import {
  assertIssuableNumber, documentNumberProblem, formatInvoiceNumber, MAX_DOCUMENT_NUMBER_LENGTH,
  NonCompliantDocumentNumberError, numberFormatProblem,
} from '../src/invoiceNumber';

const def = (key: string) => FIN_CONFIG_KEYS.find((d) => d.key === key)!;
const INVOICE = def(FIN_KEYS.invoiceNumberFormat);
const CREDIT = def(FIN_KEYS.creditNoteNumberFormat);

describe('a rendered document number', () => {
  it.each([
    ['BLI/26-27/000001', null],
    ['BLC/26-27/999999', null],
    ['INV/26-27/00017', null],
    ['A'.repeat(16), null],
  ])('%s is legal', (n, problem) => expect(documentNumberProblem(n)).toBe(problem));

  it.each([
    ['BLIS/INV/26-27/09009', /20 characters.*at most 16/],       // the seeded Broekman format that started this
    ['OTH/INV/26-27/09009', /19 characters/],                    // the other demo tenant's
    ['A'.repeat(17), /17 characters/],
    ['BLI 26-27 000001', /letters, digits/],                     // a space
    ['BLI_26-27_000001', /letters, digits/],
    ['0BLI/26-27/001', /starts with 0/],
    ['/BLI/26-27/001', /starts with 0, "\/" or "-"/],
    ['-BLI/26-27/001', /starts with 0/],
    ['', /empty/],
  ])('%s is refused with a plain sentence', (n, re) => expect(documentNumberProblem(n)).toMatch(re));

  it('assertIssuableNumber returns a legal number and throws a named error, with the limit, for an illegal one', () => {
    expect(assertIssuableNumber('BLI/26-27/000001', 'invoice')).toBe('BLI/26-27/000001');
    expect(() => assertIssuableNumber('BLIS/INV/26-27/09009', 'invoice')).toThrow(NonCompliantDocumentNumberError);
    expect(() => assertIssuableNumber('BLIS/INV/26-27/09009', 'credit note')).toThrow(/credit note number "BLIS\/INV\/26-27\/09009".*16/);
  });
  it('the advice fits the cause: a prefix with no room is told to shorten, never to widen a pad that cannot help', () => {
    const f = 'BLIS/{fy}/{seq5}';                                      // 16 characters at 99999, 17 at 100000
    let msg = '';
    try { assertIssuableNumber(formatInvoiceNumber(f, { invoiceDate: '2026-08-22', seq: 100000 }), 'invoice', { format: f, invoiceDate: '2026-08-22', seq: 100000 }); }
    catch (e) { msg = (e as Error).message; }
    expect(msg).toMatch(/Shorten the prefix/);
    expect(msg).toMatch(/at most 10 characters/);                    // 16 - 6 digits for the prefix and the financial year
    expect(msg).toMatch(/widening the \{seqN\} pad cannot help/);
    expect(msg).not.toMatch(/stored/);
  });
  it('the room is sized from the pad the format DECLARES when that is wider than the digits the sequence has so far', () => {
    // a stored BLIS/INV/{fy}/{seq5} at 9011 renders 09011 (five characters), not 9011: the prefix and year may use 16 - 5 = 11, never 12
    const f = 'BLIS/INV/{fy}/{seq5}';
    expect(formatInvoiceNumber(f, { invoiceDate: '2026-08-22', seq: 9011 })).toBe('BLIS/INV/26-27/09011');
    let msg = '';
    try { assertIssuableNumber(formatInvoiceNumber(f, { invoiceDate: '2026-08-22', seq: 9011 }), 'invoice', { format: f, invoiceDate: '2026-08-22', seq: 9011 }); }
    catch (e) { msg = (e as Error).message; }
    expect(msg).toMatch(/takes 5 digits/);
    expect(msg).toMatch(/at most 11 characters/);
    expect(msg).not.toMatch(/at most 12 characters/);
    // a bare {seq} is six digits; a sequence wider than its pad uses its own width
    const g = 'LONG/PREFIX/{fy}/{seq}';
    expect(() => assertIssuableNumber(formatInvoiceNumber(g, { invoiceDate: '2026-08-22', seq: 7 }), 'invoice', { format: g, invoiceDate: '2026-08-22', seq: 7 })).toThrow(/at most 10 characters/);
    const h = 'BLIS/{fy}/{seq3}';
    expect(() => assertIssuableNumber(formatInvoiceNumber(h, { invoiceDate: '2026-08-22', seq: 1234567 }), 'invoice', { format: h, invoiceDate: '2026-08-22', seq: 1234567 })).toThrow(/takes 7 digits.*at most 9 characters/);
  });
  it('a character problem is told to fix the characters, not to shorten', () => {
    expect(() => assertIssuableNumber('BLI 26-27 000001', 'invoice', { format: 'BLI {fy} {seq6}', invoiceDate: '2026-08-22', seq: 1 }))
      .toThrow(/only letters, digits/);
  });
  it('the limit is sixteen', () => expect(MAX_DOCUMENT_NUMBER_LENGTH).toBe(16));
});

describe('the name the demo API matches', () => {
  // routes/fin.ts and routes/fin2.ts (packages/demo-api) map this refusal to a 409 BY THIS STRING, not by instanceof, because the
  // routes keep their error tables as plain name lookups. Renaming the class or its `name` would silently turn a clean refusal into a
  // 500, so a rename must fail a test here first.
  it('NonCompliantDocumentNumberError.name is exactly the string the routes read', () => {
    const e = new NonCompliantDocumentNumberError('BLIS/INV/26-27/09009', 'invoice', 'it is 20 characters and GST (CGST Rule 46(b)) allows at most 16');
    expect(e.name).toBe('NonCompliantDocumentNumberError');
    expect(e).toBeInstanceOf(Error);
  });
});

describe('a number FORMAT, judged on its longest rendering', () => {
  it.each(['BLI/{fy}/{seq6}', 'BLC/{fy}/{seq6}', 'OTH/{fy}/{seq6}', 'OTC/{fy}/{seq6}', 'INV/{fy}/{seq5}', 'CRN/{fy}/{seq5}', 'INV/{fy}/{seq}'])(
    '%s is acceptable', (f) => expect(numberFormatProblem(f)).toBeNull());

  it.each([
    ['BLIS/INV/{fy}/{seq5}', /BLIS\/INV\/26-27\/99999.*20 characters/],     // the old Broekman series
    ['OTH/INV/{fy}/{seq5}', /19 characters/],
    ['BLI/{FY}/{seq6}', /BLI\/2026-27\/999999.*18 characters/],            // the long financial year is 7 characters, not 5
    ['BLI/{fy}', /no \{seq\}/],                                            // no sequence token: every number would collide
    ['BLI {fy} {seq6}', /letters, digits/],                                // a space
    ['BLI#{fy}#{seq6}', /letters, digits/],
    ['{seq6}/{fy}', /starts with 0/],                                      // 000001/26-27 starts with 0
    ['/BLI/{fy}/{seq5}', /starts with 0, "\/" or "-"/],
    ['-BLI/{fy}/{seq5}', /starts with 0/],
    ['BLI/{fy}/{seq20}', /pad is 20 digits wide/],
    ['BLI/{fy}/{seq7}', /17 characters/],                                  // 7-digit pad overflows by one
    ['BLI/{fy}/{seq0}', /pad of 0 digits/],                                // {seq0} used to reach the formatter and throw a plain Error (a 500)
  ])('%s is refused', (f, re) => expect(numberFormatProblem(f)).toMatch(re));
});

describe('invoice.number_format and credit_note.number_format at WRITE time', () => {
  it.each([INVOICE, CREDIT])('$key: parse refuses a 20-character format with a sentence naming the 16-character GST limit', (d) => {
    let msg = '';
    try { d.parse('BLIS/INV/{fy}/{seq5}'); } catch (e) { expect(e).toBeInstanceOf(InvalidConfigValueError); msg = (e as Error).message; }
    expect(msg).toMatch(/16 characters/);
    expect(msg).toMatch(/GST/);
    expect(msg).toContain('BLIS/INV/26-27/99999');
    expect(msg).toMatch(/BLI\/\{fy\}\/\{seq6\}/);                          // and says what a good one looks like
  });
  it.each([INVOICE, CREDIT])('$key: a write refusal is an InvalidConfigValueError that never says "stored", for {seq0} too', (d) => {
    for (const bad of ['BLIS/INV/{fy}/{seq5}', 'BLI/{fy}/{seq0}']) {
      let err: unknown;
      try { d.parse(bad); } catch (e) { err = e; }
      expect(err, bad).toBeInstanceOf(InvalidConfigValueError);          // the route maps this to 400; a plain Error would be a 500
      expect((err as Error).message, bad).not.toMatch(/stored/i);
      expect((err as Error).message, bad).toMatch(/^Invalid value for config key/);
    }
  });
  it.each([INVOICE, CREDIT])('$key: parse accepts the demo series', (d) => {
    expect(d.parse('BLI/{fy}/{seq6}')).toBe('BLI/{fy}/{seq6}');
    expect(d.parse('INV/{fy}/{seq5}')).toBe('INV/{fy}/{seq5}');
  });
  it.each([INVOICE, CREDIT])('$key: parse still refuses a non-string and an empty string', (d) => {
    expect(() => d.parse(42)).toThrow(InvalidConfigValueError);
    expect(() => d.parse('  ')).toThrow(InvalidConfigValueError);
  });
  it('the registry defaults are themselves acceptable (15 characters)', () => {
    expect(numberFormatProblem(INVOICE.defaultValue as string)).toBeNull();
    expect(numberFormatProblem(CREDIT.defaultValue as string)).toBeNull();
    expect(formatInvoiceNumber(INVOICE.defaultValue as string, { invoiceDate: '2026-08-22', seq: 99999 }).length).toBeLessThanOrEqual(16);
  });
});

describe('the Settings route runs exactly this parse', () => {
  // demo-api/routes/cfg.ts does `tenantSettingsConfig(...).describe(key).parse(value)` before it stores anything
  const svc = tenantSettingsConfig((async () => ({ rows: [] })) as never);
  it.each(['invoice.number_format', 'credit_note.number_format'])('%s: the registry the route reads refuses a 20-character format and accepts the demo one', (key) => {
    expect(() => svc.describe(key).parse('BLIS/INV/{fy}/{seq5}')).toThrow(/16 characters/);
    expect(svc.describe(key).parse('BLI/{fy}/{seq6}')).toBe('BLI/{fy}/{seq6}');
  });
  it('finance.receivables_in_trizel through the same route registry: a boolean passes, text is refused', () => {
    expect(svc.describe('finance.receivables_in_trizel').parse(false)).toBe(false);
    expect(() => svc.describe('finance.receivables_in_trizel').parse('no')).toThrow(InvalidConfigValueError);
  });
});

describe('READS never throw: a tenant that stored an older, longer format still loads', () => {
  const OLD = 'BLIS/INV/{fy}/{seq5}';
  const loaderWith = (rows: Array<{ key: string; value: unknown }>) => async () => rows;
  it('get and getRequired return the stored value even though the same value is refused on a write', async () => {
    const svc = new ConfigService(loaderWith([{ key: FIN_KEYS.invoiceNumberFormat, value: OLD }, { key: FIN_KEYS.creditNoteNumberFormat, value: 'BLIS/CRN/{fy}/{seq5}' }]));
    for (const d of FIN_CONFIG_KEYS) svc.registerKey(d);
    expect(() => INVOICE.parse(OLD)).toThrow(InvalidConfigValueError);
    expect(await svc.get<string>(FIN_KEYS.invoiceNumberFormat, { accountId: 'a' })).toBe(OLD);
    expect(await svc.getRequired<string>(FIN_KEYS.creditNoteNumberFormat, { accountId: 'a' })).toBe('BLIS/CRN/{fy}/{seq5}');
  });
  it('financeConfig(), the one the services read through, behaves the same', async () => {
    const cfg = financeConfig((async () => ({ rows: [{ key: FIN_KEYS.invoiceNumberFormat, value: OLD }] })) as never);
    expect(await cfg.get<string>(FIN_KEYS.invoiceNumberFormat, { accountId: 'a' })).toBe(OLD);
  });
  it('but the ISSUE-time guard still refuses a number that format would produce', () => {
    expect(() => assertIssuableNumber(formatInvoiceNumber(OLD, { invoiceDate: '2026-08-22', seq: 9009 }), 'invoice')).toThrow(NonCompliantDocumentNumberError);
  });
  it('and a {seq5} pad that has outgrown its width is refused at issue, not written', () => {
    const f = 'BLIS/{fy}/{seq5}';                                          // 16 characters at 99999
    expect(assertIssuableNumber(formatInvoiceNumber(f, { invoiceDate: '2026-08-22', seq: 99999 }), 'invoice')).toBe('BLIS/26-27/99999');
    expect(() => assertIssuableNumber(formatInvoiceNumber(f, { invoiceDate: '2026-08-22', seq: 100000 }), 'invoice')).toThrow(/17 characters/);
  });
});

describe('finance.receivables_in_trizel (OQ-061)', () => {
  const d = def(FIN_KEYS.receivablesInTrizel);
  it('is registered, tenant-scoped, and defaults to true', () => {
    expect(FIN_KEYS.receivablesInTrizel).toBe('finance.receivables_in_trizel');
    expect(d).toBeDefined();
    expect(d.scope).toBe('tenant');
    expect(d.defaultValue).toBe(true);
  });
  it('accepts only a boolean', () => {
    expect(d.parse(false)).toBe(false);
    expect(d.parse(true)).toBe(true);
    expect(() => d.parse('false')).toThrow(InvalidConfigValueError);
    expect(() => d.parse(0)).toThrow(InvalidConfigValueError);
  });
  it('its description cites OQ-061 and says what false means', () => {
    expect(d.description).toMatch(/OQ-061/);
    expect(d.description).toMatch(/when off, receivables, receipts and ageing are kept in the company's own accounting system/);
    expect(d.description).toMatch(/hide them/);
  });
  it('is shown to every tenant\'s admin, so its description, label and group name no client or product', () => {
    const svc = tenantSettingsConfig((async () => ({ rows: [] })) as never);
    const row = settingsRegistry(svc).find((r) => r.key === 'finance.receivables_in_trizel')!;
    // every text field the descriptor carries to the Settings screen (the descriptor has no separate help text)
    for (const text of [d.description, row.label, row.group]) {
      expect(text).not.toMatch(/CargoWise|Broekman|Lovisa|BLIS/i);
    }
  });
  it('appears on the Settings screen in the Finance group with its label, as a toggle', () => {
    const svc = tenantSettingsConfig((async () => ({ rows: [] })) as never);
    const row = settingsRegistry(svc).find((r) => r.key === 'finance.receivables_in_trizel')!;
    expect(row.group).toBe('Finance');
    expect(row.label).toBe('Receivables, receipts and ageing are kept in Trizel');
    expect(row.control).toBe('boolean');
    expect(row.assumption).toBe('OQ-061');
    expect(row.scope).toBe('tenant');
  });
});
