/**
 * GST state codes (the two-digit codes that lead every GSTIN and that the e-invoice schema
 * wants in SellerDtls.Stcd / BuyerDtls.Stcd / BuyerDtls.Pos). Statutory constants, not tenant
 * configuration. house_records stores state NAMES as free text (migration 003 note: the
 * platform has no states table), so the print model resolves names here; an unknown name
 * yields null and a warning on the print model, never a guess.
 */
const STATE_CODES: ReadonlyArray<readonly [string, string]> = [
  ['Jammu and Kashmir', '01'], ['Himachal Pradesh', '02'], ['Punjab', '03'], ['Chandigarh', '04'],
  ['Uttarakhand', '05'], ['Haryana', '06'], ['Delhi', '07'], ['Rajasthan', '08'], ['Uttar Pradesh', '09'],
  ['Bihar', '10'], ['Sikkim', '11'], ['Arunachal Pradesh', '12'], ['Nagaland', '13'], ['Manipur', '14'],
  ['Mizoram', '15'], ['Tripura', '16'], ['Meghalaya', '17'], ['Assam', '18'], ['West Bengal', '19'],
  ['Jharkhand', '20'], ['Odisha', '21'], ['Chhattisgarh', '22'], ['Madhya Pradesh', '23'], ['Gujarat', '24'],
  ['Dadra and Nagar Haveli and Daman and Diu', '26'], ['Maharashtra', '27'], ['Karnataka', '29'], ['Goa', '30'],
  ['Lakshadweep', '31'], ['Kerala', '32'], ['Tamil Nadu', '33'], ['Puducherry', '34'],
  ['Andaman and Nicobar Islands', '35'], ['Telangana', '36'], ['Andhra Pradesh', '37'], ['Ladakh', '38'],
];

/**
 * The list itself, exported for the ONE consumer that needs to offer a choice rather than resolve
 * one: the customer form (AT-COM-003). A state picker built from a second list is how the form and
 * `public.gst_state_code` come to disagree, and dom070's CHECK refuses whatever the two of them
 * disagree about. `packages/domain/tests/cusCustomers.integration.test.ts` asserts that EVERY entry
 * here resolves to the same code through the database function, and that the function knows no code
 * this list is missing, so "one source" is a measured claim and not a comment.
 */
export const GST_STATES: ReadonlyArray<{ name: string; code: string }> =
  STATE_CODES.map(([name, code]) => ({ name, code }));

const byName = new Map<string, string>(STATE_CODES.map(([n, c]) => [n.toLowerCase(), c]));

/** 'Tamil Nadu' -> '33'; also accepts a code already ('33' -> '33'). null when unknown. */
export function gstStateCode(stateNameOrCode: string | null | undefined): string | null {
  if (!stateNameOrCode) return null;
  const s = String(stateNameOrCode).trim();
  if (/^\d{2}$/.test(s)) return nameForCode(s) ? s : null;
  return byName.get(s.toLowerCase()) ?? null;
}

export function nameForCode(code: string): string | null {
  const hit = STATE_CODES.find(([, c]) => c === code);
  return hit ? hit[0] : null;
}
