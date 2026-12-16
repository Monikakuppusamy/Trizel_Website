/** #430 · the LR detail screen's insurance section (1A-LR-003 AC-1, 1A-LR-014). */
import { describe, it, expect } from 'vitest';
import { lrInsuranceView } from '../lrInsurance';

describe('lrInsuranceView', () => {
  it('shows the insurer, the policy and the insured value of an insured LR', () => {
    // The TRZ-265 evidence row: BLIS/MAA/26/001037, insured for Rs. 3,75,000.
    const v = lrInsuranceView({
      insured: true, insurer_name: 'New India Assurance', insurance_policy_number: 'NIA/MC/2026/TRZ265-B', insured_value_paise: 37500000,
    });
    expect(v).toEqual({ insured: true, insurer: 'New India Assurance', policyNumber: 'NIA/MC/2026/TRZ265-B', insuredValue: '₹3,75,000.00' });
  });

  it('reads the insured value when pg returns the bigint as a string', () => {
    const v = lrInsuranceView({ insured: true, insurer_name: 'X', insurance_policy_number: 'P', insured_value_paise: '37500000' });
    expect(v.insured && v.insuredValue).toBe('₹3,75,000.00');
  });

  it('says plainly when an LR is not insured, with no internal reference in the text', () => {
    for (const insured of [false, null]) {
      const v = lrInsuranceView({ insured, insurer_name: null, insurance_policy_number: null, insured_value_paise: null });
      expect(v).toEqual({ insured: false, statement: 'Not insured. No insurance cover is recorded on this LR.' });
      expect(v.insured ? '' : v.statement).not.toMatch(/docs\/|§/);
    }
  });

  it('ignores stray cover details on an LR that is not insured', () => {
    const v = lrInsuranceView({ insured: false, insurer_name: 'Left over', insurance_policy_number: 'OLD-1', insured_value_paise: 100 });
    expect(v.insured).toBe(false);
  });

  it('shows a dash for a detail the operator left blank, never "null" or an empty cell', () => {
    const v = lrInsuranceView({ insured: true, insurer_name: '  ', insurance_policy_number: null, insured_value_paise: null });
    expect(v).toEqual({ insured: true, insurer: '—', policyNumber: null, insuredValue: '—' });
    const zero = lrInsuranceView({ insured: true, insurer_name: 'X', insurance_policy_number: '', insured_value_paise: 0 });
    expect(zero.insured && zero.insuredValue).toBe('₹0.00');
    expect(zero.insured && zero.policyNumber).toBeNull();
  });
});
