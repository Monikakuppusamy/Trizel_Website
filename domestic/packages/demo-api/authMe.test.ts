/**
 * GET /auth/me, the response builder, with no database and no API running (so unlike
 * shellAuth.integration.test.ts it can never be silently skipped).
 *
 * It pins what the registry comment in buySideConfidentiality.test.ts promises about this endpoint: it is
 * labelled 'staff' because no label means "any signed-in seat, its own data only", it is reached by customers,
 * and so it must carry exactly the caller's own seat, no money and nobody else.
 */
import { describe, it, expect } from 'vitest';
import { buildMe, flagValue, ME_KEYS, ME_CAN_KEYS, ME_FEATURE_KEYS } from './authMe';
import { CREATE_PERMISSIONS } from '../domain/src/invoiceService';
import { RECORD_PERMISSIONS } from '../domain/src/provisionService';
import { DESK_PERSONAS } from './routes/fin';
import { OPS_ALLOWED } from './routes/ops';
import { REPORT_PERSONAS, PROJECTION_PERSONAS } from './routes/rpt';

const MONEY = /(paise|amount|price|cost|margin|profit|gp_|rate|balance|total|outstanding|invoice)/i;
const PERSONAS = ['operations', 'supervisor', 'finance', 'management', 'driver', 'airport', 'delivery', 'customer'];
const base = (persona: string, permissions: string[]) =>
  ({ name: 'Test Person', persona, signedInAt: Date.UTC(2026, 9, 21), authority: { permissions }, accountName: 'Some Company', matrixDisplayName: null, receivablesInTrizel: true });

describe('GET /auth/me · the response builder', () => {
  it('carries exactly the documented keys, for every persona, and no money-shaped key', () => {
    for (const p of PERSONAS) {
      const m = buildMe(base(p, ['invoices.create']))!;
      expect(Object.keys(m).sort(), `${p}: a new field on /auth/me must be decided in authMe.ts and here`).toEqual([...ME_KEYS]);
      expect(Object.keys(m.can).sort(), p).toEqual([...ME_CAN_KEYS]);
      expect(Object.keys(m.features).sort(), p).toEqual([...ME_FEATURE_KEYS]);
      expect(Object.keys(m).filter((k) => MONEY.test(k)), p).toEqual([]);
      expect(Object.values(m).filter((v) => typeof v === 'number'), `${p}: the only number is the permission count`).toEqual([1]);
    }
  });

  it('is a function of the seat alone: it names nobody else and nothing from another company', () => {
    const m = JSON.stringify(buildMe(base('customer', [])));
    expect(m).toContain('Test Person');
    expect(m).toContain('Some Company');
    expect(m).not.toMatch(/user_id|account_id|email|phone|token/i);
  });

  it('FAILS CLOSED: no resolvable platform authority gives null (the route answers 503), never all-false flags', () => {
    for (const p of PERSONAS) expect(buildMe({ ...base(p, []), authority: null }), p).toBeNull();
  });

  it('every flag is read from the very sets the routes enforce', () => {
    for (const p of PERSONAS) {
      const none = buildMe(base(p, []))!, all = buildMe(base(p, [...CREATE_PERMISSIONS, ...RECORD_PERMISSIONS]))!;
      expect(none.can.read_reports).toBe(REPORT_PERSONAS.has(p));
      expect(none.can.rebuild_projection).toBe(PROJECTION_PERSONAS.has(p));
      expect(none.can.finance_desk).toBe(DESK_PERSONAS.has(p));
      expect(none.can.ops_commands).toBe((OPS_ALLOWED[p] ?? []).length > 0);
      expect(none.ops_command_types).toEqual([...(OPS_ALLOWED[p] ?? [])]);
      // the persona gate and the permission check must BOTH admit
      expect(none.can.invoice_write, `${p} with no permission`).toBe(false);
      expect(none.can.record_receipts, `${p} with no permission`).toBe(false);
      expect(all.can.invoice_write, `${p} with the permission`).toBe(DESK_PERSONAS.has(p));
      expect(all.can.record_receipts, `${p} with the permission`).toBe(DESK_PERSONAS.has(p));
    }
  });

  it('uses the platform role label when there is one, and a plain seat name when there is not (never a raw role key)', () => {
    expect(buildMe({ ...base('management', []), matrixDisplayName: 'Broekman Management' })!.role_display).toBe('Broekman Management');
    expect(buildMe(base('finance', []))!.role_display).toBe('Finance');
  });

  it('features.receivables follows the tenant switch, both ways, and never touches the permission flags', () => {
    for (const p of PERSONAS) {
      const on = buildMe({ ...base(p, ['invoices.create']), receivablesInTrizel: true })!;
      const off = buildMe({ ...base(p, ['invoices.create']), receivablesInTrizel: false })!;
      expect(on.features, p).toEqual({ receivables: true });
      expect(off.features, p).toEqual({ receivables: false });
      expect(off.can, `${p}: hiding receivables changes nothing about what the seat may do`).toEqual(on.can);
    }
  });
});

describe('flagValue · reading the tenant switch out of a jsonb value', () => {
  it('only an unambiguous "off" turns the switch off', () => {
    for (const v of [false, 0, 'false', 'FALSE', ' no ', 'off', '0']) expect(flagValue(v, true), String(v)).toBe(false);
    for (const v of [true, 1, 'true', 'yes', 'on', '1']) expect(flagValue(v, false), String(v)).toBe(true);
  });
  it('anything unreadable keeps the default, so an unparseable or missing value never silently hides a screen', () => {
    for (const v of [null, undefined, {}, [], 'maybe', '', 2, NaN]) {
      expect(flagValue(v, true), String(v)).toBe(true);
      expect(flagValue(v, false), String(v)).toBe(false);
    }
  });
});
