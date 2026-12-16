/**
 * Safe values for PostgREST filter strings.
 *
 * The Supabase builder's `.or('a.eq.1,b.eq.2')` (and `.and`, `.not`, `.filter`) takes a small filter language in a
 * string: "," separates conditions, "(" and ")" group them, "." separates column, operator and value. A value spliced
 * into that string as is can end its condition and add new ones. Every value that reaches such a string must go through
 * one of the functions below, so it is read as one operand and nothing more.
 *
 * How it works: PostgREST reads a double-quoted value in a logic tree as a single value, and inside the quotes a
 * backslash escapes the next character (`pQuotedValue` in PostgREST's QueryParams parser). So `filterValue` wraps the
 * value in double quotes and escapes `\` and `"`. A quoted value must be followed by "," or ")", which is how these
 * values are used.
 *
 * Where a single column is filtered, prefer the typed builder calls (`.eq`, `.ilike`, `.in`): the client sends those as
 * the operand of one filter and needs none of this.
 *
 * LIKE wildcards: in a `like` or `ilike` value, `%` and `_` are SQL wildcards and PostgREST also reads `*` as `%`.
 * `filterContains` keeps them as wildcards (that is what a search box did before), which can widen the match on that one
 * column but cannot add a condition.
 */

/** Longest free-text search term passed on; anything longer is cut, never sent whole. */
export const MAX_FILTER_SEARCH_LENGTH = 100;

/** Longest exact value (a code, a name) accepted into a filter string. */
export const MAX_FILTER_VALUE_LENGTH = 200;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Thrown when a value cannot be placed in a filter string: not a uuid where one is required, or too long. */
export class FilterValueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FilterValueError';
  }
}

/** True when `value` is a uuid (any version), the only shape `filterUuid` accepts. */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function quote(text: string): string {
  return `"${text.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

/**
 * An exact operand for a filter string (`col.eq.${filterValue(x)}`, `col.ilike.${filterValue(x)}`): the value in double
 * quotes, with `\` and `"` escaped. Throws FilterValueError when it is longer than MAX_FILTER_VALUE_LENGTH.
 */
export function filterValue(value: string | number): string {
  const text = String(value);
  if (text.length > MAX_FILTER_VALUE_LENGTH) {
    throw new FilterValueError(`filter value longer than ${MAX_FILTER_VALUE_LENGTH} characters`);
  }
  return quote(text);
}

/**
 * Trim a free-text search term and cut it to `maxLength`. Returns '' for nothing, so callers can skip the filter.
 */
export function boundedSearchTerm(term: string | null | undefined, maxLength = MAX_FILTER_SEARCH_LENGTH): string {
  if (typeof term !== 'string') return '';
  return term.trim().slice(0, maxLength).trim();
}

/**
 * A "contains" pattern for `ilike` or `like` inside a filter string: `col.ilike.${filterContains(search)}`. The term is
 * trimmed, cut to `maxLength`, wrapped in `%...%` and quoted.
 */
export function filterContains(term: string, maxLength = MAX_FILTER_SEARCH_LENGTH): string {
  return quote(`%${boundedSearchTerm(term, maxLength)}%`);
}

/** A uuid for a filter string (`col.eq.${filterUuid(id)}`). Throws FilterValueError for anything that is not a uuid. */
export function filterUuid(value: unknown): string {
  if (!isUuid(value)) {
    throw new FilterValueError('expected a uuid in a filter value');
  }
  return value;
}
