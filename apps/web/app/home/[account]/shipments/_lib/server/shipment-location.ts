import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { Database } from '~/lib/database.types';

/**
 * Shared helpers for resolving shipment origin/destination ports against the
 * public.locations reference table. Used by:
 *   - shipment create/edit (codes come from the searchable picker)
 *   - template upload (free-text values resolved to a code where possible)
 *
 * Only PORT and AIRPORT locations are considered (matches the picker filter).
 * Returns both the canonical code and name so callers can store the
 * denormalized pair (shipments.origin_location_code + origin_location).
 */
export interface ResolvedLocation {
  code: string;
  name: string;
}

const SHIPMENT_LOCATION_TYPES = ['PORT', 'AIRPORT'] as const;

function toResolved(row: {
  location_code: string;
  description: string | null;
  city_name: string | null;
}): ResolvedLocation {
  return {
    code: row.location_code,
    name: row.description ?? row.city_name ?? row.location_code,
  };
}

/**
 * Resolve a single location by its exact code (case-insensitive). Returns null
 * for a blank code or when no active PORT/AIRPORT matches.
 */
export async function resolveLocationByCode(
  client: SupabaseClient<Database>,
  code: string | null | undefined,
): Promise<ResolvedLocation | null> {
  const trimmed = code?.trim();
  if (!trimmed) return null;

  const { data } = await client
    .from('locations')
    .select('location_code, description, city_name')
    .ilike('location_code', trimmed)
    .eq('is_active', true)
    .in('location_type', [...SHIPMENT_LOCATION_TYPES])
    .limit(1)
    .maybeSingle();

  return data ? toResolved(data) : null;
}

/**
 * Load a lookup of every active PORT/AIRPORT keyed (lower-cased) by code,
 * description and city name, so a free-text template value can be resolved to a
 * canonical {code, name} in memory (the table is small). Resolution is
 * exact-match (case-insensitive); unmatched values fall back to the raw text.
 */
export async function loadLocationLookup(
  client: SupabaseClient<Database>,
): Promise<Map<string, ResolvedLocation>> {
  const map = new Map<string, ResolvedLocation>();

  const { data, error } = await client
    .from('locations')
    .select('location_code, description, city_name')
    .eq('is_active', true)
    .in('location_type', [...SHIPMENT_LOCATION_TYPES]);

  if (error || !data) return map;

  for (const row of data) {
    const entry = toResolved(row);
    const add = (key: string | null) => {
      const k = key?.trim().toLowerCase();
      if (k && !map.has(k)) map.set(k, entry);
    };
    add(row.location_code);
    add(row.description);
    add(row.city_name);
  }

  return map;
}

/** Look up a free-text value in a lookup built by loadLocationLookup. */
export function resolveLocationFromLookup(
  lookup: Map<string, ResolvedLocation>,
  value: string | null | undefined,
): ResolvedLocation | null {
  const key = value?.trim().toLowerCase();
  if (!key) return null;
  return lookup.get(key) ?? null;
}
