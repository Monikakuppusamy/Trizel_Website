/**
 * The 409 mapping for a document number that would break the 16-character GST limit.
 *
 * `NonCompliantDocumentNumberError` is thrown by invoice issue and credit-note issue and nothing is issued. Both
 * route files turn domain errors into HTTP statuses with their own `statusFor`; an error they do not know becomes a
 * 500 {error:'internal'}, which the desk shows as a generic failure for what is a business refusal. The class lives in
 * the domain package, so the routes match it by NAME (the way ZodError is matched), and this test builds a plain Error
 * with that name so it needs neither the class nor a database.
 */
import { describe, it, expect } from 'vitest';
import { statusFor as finStatusFor } from './routes/fin';
import { statusFor as fin2StatusFor } from './routes/fin2';

const refusal = () => Object.assign(new Error('Invoice number BLIS/INV/2026-27/000123456789 is 24 characters; GST allows at most 16. Nothing was issued.'), { name: 'NonCompliantDocumentNumberError' });

describe('statusFor · NonCompliantDocumentNumberError is a 409 refusal, not a 500', () => {
  it('routes/fin.ts (invoice issue)', () => { expect(finStatusFor(refusal())).toBe(409); });
  it('routes/fin2.ts (credit note issue)', () => { expect(fin2StatusFor(refusal())).toBe(409); });
  it('matches by exact name only: a look-alike or a plain error is still unknown (null: the server answers 500)', () => {
    for (const f of [finStatusFor, fin2StatusFor]) {
      expect(f(Object.assign(new Error('x'), { name: 'NonCompliantDocumentNumber' }))).toBeNull();
      expect(f(new Error('boom'))).toBeNull();
    }
  });
  it('leaves the neighbouring mappings alone', () => {
    expect(finStatusFor(Object.assign(new Error('z'), { name: 'ZodError' }))).toBe(400);
    expect(fin2StatusFor({ code: 'FN006' })).toBe(409);
  });
});
