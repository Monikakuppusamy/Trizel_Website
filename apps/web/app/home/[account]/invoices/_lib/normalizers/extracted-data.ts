import type { CurrencyLineItem } from '../schemas/enhanced-extracted-data.schema';

/**
 * Plan 50-16 — Read-boundary normalizer for invoice line items.
 *
 * Maps legacy JSONB field aliases used by seed invoices (INV-VAL-006,
 * INV-VAL-007, INV-VAL-008 — see supabase/seeds/validation-test-data.sql)
 * to the canonical CurrencyLineItem shape consumed by Phase 50's inline
 * edit form and the dual-write to invoices.extracted_data.line_items.
 *
 * Field aliases:
 *   - `unit_rate` (legacy) → `rate` (canonical)
 *   - `currency`  (legacy) → `currency_code` (canonical)
 *
 * Precedence: when BOTH alias and canonical fields are present, canonical
 * wins. This makes the normalizer idempotent for already-canonical input
 * (new uploads from the Gemini extraction pipeline), and ensures any
 * Phase 50 save that has propagated canonical values back into a legacy
 * row is treated as the source of truth on the next read.
 *
 * Non-numeric `unit_rate` is parsed via Number(); NaN drops the field
 * (we do NOT coerce to 0, because 0 is a legitimate edited value and
 * silent coercion is exactly the data-loss bug this module exists to
 * prevent). Non-string `currency` is dropped (we do NOT coerce to null).
 *
 * The normalizer is the SOLE invocation site for this mapping. Adding
 * additional aliases or new canonical fields must update this file and
 * its test fixture — no ad-hoc mapping elsewhere.
 */
export function normalizeLineItem(raw: unknown): CurrencyLineItem {
  const r = (raw ?? {}) as Record<string, unknown>;

  // Pass through every original field so charge_code, segment, tax_info,
  // exchange_rate_formula, etc. survive the normalize step.
  const out: Record<string, unknown> = { ...r };

  // rate (canonical) wins over unit_rate (legacy).
  if (typeof r.rate !== 'number') {
    const aliasRaw = r.unit_rate;
    if (typeof aliasRaw === 'number' && !Number.isNaN(aliasRaw)) {
      out.rate = aliasRaw;
    } else if (typeof aliasRaw === 'string') {
      const parsed = Number(aliasRaw);
      if (!Number.isNaN(parsed)) {
        out.rate = parsed;
      }
    }
  }
  // Discard the legacy alias key once mapped so downstream code reads
  // the canonical key exclusively. This keeps the dual-write output clean.
  delete out.unit_rate;

  // currency_code (canonical) wins over currency (legacy).
  if (typeof r.currency_code !== 'string') {
    if (typeof r.currency === 'string') {
      out.currency_code = r.currency;
    }
  }
  delete out.currency;

  return out as unknown as CurrencyLineItem;
}

/**
 * Array helper — applies normalizeLineItem to each element. Accepts a
 * loosely-typed input from the JSONB read site (where `line_items` is
 * `unknown[]`) and returns a typed array suitable for downstream code.
 */
export function normalizeLineItems(raw: unknown[]): CurrencyLineItem[] {
  return raw.map((item) => normalizeLineItem(item));
}
