/**
 * The LR's insurance, as the LR detail screen shows it (#430, 1A-LR-003 AC-1, 1A-LR-014).
 *
 * 1A-LR-003 asks for all nine sections of the LR on the screen as well as in the stored record, and
 * section 8 is insurance. dom109 stores it on house_records (`insured`, `insurer_name`,
 * `insurance_policy_number`, `insured_value_paise`) and the lorry receipt prints it; until #430 the
 * screen did not show it at all.
 *
 * Pure, so the wording and the money formatting are tested without a browser. The value is integer
 * paise; pg returns a bigint column as a string, so a string is accepted and converted once, here.
 */
import { formatCell } from '../rpt/format';

export interface LrInsuranceFields {
  insured: boolean | null;
  insurer_name: string | null;
  insurance_policy_number: string | null;
  insured_value_paise: number | string | null;
}

export type LrInsuranceView =
  | { insured: false; statement: string }
  | { insured: true; insurer: string; policyNumber: string | null; insuredValue: string };

const NOT_RECORDED = '—';

export function lrInsuranceView(lr: LrInsuranceFields): LrInsuranceView {
  if (!lr.insured) return { insured: false, statement: 'Not insured. No insurance cover is recorded on this LR.' };
  const insurer = lr.insurer_name?.trim();
  const policy = lr.insurance_policy_number?.trim();
  const value = lr.insured_value_paise === null || lr.insured_value_paise === '' ? null : Number(lr.insured_value_paise);
  return {
    insured: true,
    insurer: insurer || NOT_RECORDED,
    policyNumber: policy || null,
    insuredValue: value === null || !Number.isFinite(value) ? NOT_RECORDED : formatCell('amount_paise', value),
  };
}
