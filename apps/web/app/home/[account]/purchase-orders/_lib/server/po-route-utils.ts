/**
 * Pure (no-DB) helpers shared by the PO -> LSP route matching.
 * Kept separate so the batched matcher file stays small.
 */

// Free-text PO `country` aliases seen in Lovisa data -> ISO-3166 alpha-2.
export const PO_COUNTRY_ALIASES: Record<string, string> = {
  USA: 'US',
  UK: 'GB',
  UAE: 'AE',
  AU: 'AU',
};

/** Resolve a free-text country (e.g. "Australia", "AU", "USA") to country codes. */
export function resolveCountryCodes(
  raw: string | null,
  countries: Array<{ country_code: string; country_name: string }>,
): string[] {
  if (!raw) return [];

  const trimmed = raw.trim();
  const alias = PO_COUNTRY_ALIASES[trimmed.toUpperCase()];
  const codeGuess = alias ?? (trimmed.length === 2 ? trimmed.toUpperCase() : null);
  const lower = trimmed.toLowerCase();

  const out = new Set<string>();
  for (const c of countries) {
    if (codeGuess && c.country_code === codeGuess) out.add(c.country_code);
    else if (c.country_name.toLowerCase().includes(lower)) out.add(c.country_code);
  }
  return [...out];
}

/** "CNSHA · Shanghai Port, China" style label, with graceful fallback to the code. */
export function buildLocationLabel(
  code: string,
  loc?: { description: string | null; city_name: string | null } | null,
  countryName?: string | null,
): string {
  const place = loc?.description ?? loc?.city_name;
  if (place && countryName) return `${code} · ${place}, ${countryName}`;
  if (place) return `${code} · ${place}`;
  return code;
}

/**
 * Stable key identifying a PO's route. Two POs can be bulk-assigned together
 * only when their route keys are equal (same origin + destination country).
 */
export function routeKey(
  originCountryCode: string | null,
  destinationCountryCode: string | null,
): string {
  return `${originCountryCode ?? 'ANY'}__${destinationCountryCode ?? 'NONE'}`;
}
