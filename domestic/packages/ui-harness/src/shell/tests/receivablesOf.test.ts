/** The tenant switch as the client reads it: unknown, missing or malformed means SHOW; only an explicit false hides. */
import { describe, it, expect } from 'vitest';
import { receivablesOf } from '../MeContext';

describe('receivablesOf', () => {
  it('only an explicit false hides receivables', () => {
    expect(receivablesOf({ features: { receivables: false } })).toBe(false);
    expect(receivablesOf({ features: { receivables: true } })).toBe(true);
  });
  it('an answer with no features at all (an older server) shows them, and does not throw', () => {
    expect(() => receivablesOf({} as any)).not.toThrow();
    expect(receivablesOf({} as any)).toBe(true);
    expect(receivablesOf({ features: undefined })).toBe(true);
    expect(receivablesOf({ features: {} } as any)).toBe(true);
  });
  it('no answer yet (null) shows them', () => { expect(receivablesOf(null)).toBe(true); });
});
