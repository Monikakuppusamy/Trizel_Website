/**
 * Phone numbers as the WhatsApp Cloud API wants them: international digits, country code first,
 * no "+", no punctuation. `919800000010`, not `+91 98000 00010`.
 *
 * `customer_contacts.phone` is free text typed into a contact card, so it arrives in every shape a
 * person writes a number in. This is the one place that decides which shapes mean ONE number, and
 * it errs towards refusing: a number we cannot place is reported as unreachable (the processor
 * records a visible `skipped` dispatch), because the alternative is sending a customer's pre-alert
 * to a stranger. A guessed country code is not a harmless guess.
 *
 * The same string is the dispatch's `recipient` and half of its dedupe key, so two spellings of one
 * handset must normalise to the same value or the idempotency guarantee quietly stops covering it.
 */

/** Phase 1A is domestic Indian air logistics. A tenant setting can carry this later (see below). */
export const DEFAULT_COUNTRY_CODE = '91';

/** E.164: at most 15 digits, and a country code never begins with 0. */
const INTERNATIONAL = /^[1-9][0-9]{7,14}$/;
/** Indian mobile numbers begin 6 to 9. A landline cannot receive WhatsApp, so it is refused here. */
const INDIAN_MOBILE = /^[6-9][0-9]{9}$/;

/**
 * TODO(whatsapp-country-code): `defaultCountryCode` is a parameter so a tenant can carry its own
 * (a tenant_config key read by the processor). Until one exists every caller gets India, which is
 * right for both live and planned tenants (Lovisa, Broekman) and wrong for the first foreign one.
 */
export function normaliseMsisdn(
  raw: string | null | undefined,
  defaultCountryCode: string = DEFAULT_COUNTRY_CODE,
): string | null {
  if (raw === null || raw === undefined) return null;
  // Only the punctuation people put in phone numbers is forgiven. Letters, extensions and
  // anything else mean this is not a number we can read.
  const compact = String(raw).trim().replace(/[\s().-]/g, '');
  if (!/^\+?[0-9]+$/.test(compact)) return null;

  if (compact.startsWith('+')) {
    const digits = compact.slice(1);
    return INTERNATIONAL.test(digits) ? digits : null;
  }
  if (compact.startsWith('00')) {                       // the international call prefix
    const digits = compact.slice(2);
    return INTERNATIONAL.test(digits) ? digits : null;
  }

  // No country code was written. Accept only the shapes that cannot mean anything else.
  const national = (digits: string): string | null => {
    if (digits.length !== 10) return null;
    if (defaultCountryCode === DEFAULT_COUNTRY_CODE && !INDIAN_MOBILE.test(digits)) return null;
    const full = `${defaultCountryCode}${digits}`;
    return INTERNATIONAL.test(full) ? full : null;
  };
  if (compact.length === 10) return national(compact);
  if (compact.length === 11 && compact.startsWith('0')) return national(compact.slice(1));   // trunk prefix
  if (compact.length === defaultCountryCode.length + 10 && compact.startsWith(defaultCountryCode)) {
    return national(compact.slice(defaultCountryCode.length));                              // already prefixed
  }
  return null;
}
