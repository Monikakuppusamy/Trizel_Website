/**
 * TRZ-524 · whether a carrier matches what was typed in a carrier picker or filter: name or code, any case, anywhere
 * in the text. An empty search matches every carrier. Shared by the form's picker and the list filters, so both search
 * the full carrier list the same way.
 */
export function matchesCarrierSearch(
  carrier: { carrier_name: string; carrier_code?: string | null },
  search: string,
): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;

  return (
    carrier.carrier_name.toLowerCase().includes(term) ||
    (carrier.carrier_code ?? '').toLowerCase().includes(term)
  );
}
