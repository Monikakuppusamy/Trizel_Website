/**
 * TRZ-213 · the 409 for an unmapped CargoWise One charge code (Vishnu's review point 6).
 *
 * invoiceService.issue and creditNoteService.issue throw UnmappedChargeCodesError before a number is drawn; a path that
 * reaches the dom183 trigger instead gets SQLSTATE FN019. Both are a business refusal, so both route files must answer
 * 409 and not the 500 an unknown error becomes.
 */
import { describe, it, expect } from 'vitest';
import { UnmappedChargeCodesError } from '../domain/src/cw1Mapping';
import { statusFor as finStatusFor } from './routes/fin';
import { statusFor as fin2StatusFor } from './routes/fin2';

describe('statusFor · an unmapped CW1 charge code is a 409 refusal, not a 500', () => {
  it('routes/fin.ts (invoice issue): the service error and the trigger SQLSTATE', () => {
    expect(finStatusFor(new UnmappedChargeCodesError('invoice', ['FREIGHT'], 'igst'))).toBe(409);
    expect(finStatusFor({ code: 'FN019' })).toBe(409);
  });

  it('routes/fin2.ts (credit note issue): the service error and the trigger SQLSTATE', () => {
    expect(fin2StatusFor(new UnmappedChargeCodesError('credit note', ['HANDLING', 'PACKING'], 'cgst_sgst'))).toBe(409);
    expect(fin2StatusFor({ code: 'FN019' })).toBe(409);
  });

  it('does not take FN015, which is the sealed credit note (dom134), as the mapping refusal', () => {
    expect(finStatusFor({ code: 'FN015' })).toBeNull();
  });
});
