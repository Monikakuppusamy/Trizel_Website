'use server';

import { filterContains } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

interface SearchLocationsParams {
  search?: string;
  locationType?: string;
  /** Match any of several types (e.g. ['PORT','AIRPORT']). Takes precedence over locationType. */
  locationTypes?: string[];
  countryCode?: string;
  limit?: number;
  offset?: number;
}

interface Location {
  id: string;
  location_code: string;
  description: string;
  city_name: string;
  state_province?: string;
  location_type: string;
  latitude?: number;
  longitude?: number;
  is_active: boolean;
  country?: {
    id: string;
    country_code: string;
    country_name: string;
  };
}

export async function searchLocations({
  search = '',
  locationType,
  locationTypes,
  countryCode,
  limit = 50,
  offset = 0,
}: SearchLocationsParams): Promise<{
  locations: Location[];
  totalCount: number;
}> {
  const supabase = getSupabaseServerClient();

  try {
    // Build the query
    let query = supabase
      .from('locations')
      .select(`
        *,
        country:countries!inner(
          id,
          country_code,
          country_name
        )
      `, { count: 'exact' })
      .eq('is_active', true);

    // Filter by country code if specified
    if (countryCode) {
      query = query.eq('country.country_code', countryCode);
    }

    // Add search filter if provided
    if (search && search.trim()) {
      const searchTerm = search.trim();
      // Search in location code, city name, and description
      // Note: Can't search on related country.country_code in or clause
      query = query.or(
        `location_code.ilike.${filterContains(searchTerm)},` +
        `city_name.ilike.${filterContains(searchTerm)},` +
        `description.ilike.${filterContains(searchTerm)}`
      );
    }

    // Filter by location type(s). locationTypes (array) takes precedence.
    if (locationTypes && locationTypes.length > 0) {
      query = query.in('location_type', locationTypes as any);
    } else if (locationType) {
      query = query.eq('location_type', locationType as any);
    }

    // Add pagination and ordering
    query = query
      .order('location_code')
      .range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    if (error) {
      console.error('Error searching locations:', error);
      return { locations: [], totalCount: 0 };
    }

    return {
      locations: (data || []) as any,
      totalCount: count || 0,
    };
  } catch (error) {
    console.error('Unexpected error searching locations:', error);
    return { locations: [], totalCount: 0 };
  }
}

// Get a single location by code
export async function getLocationByCode(locationCode: string): Promise<Location | null> {
  const supabase = getSupabaseServerClient();
  
  try {
    const { data, error } = await supabase
      .from('locations')
      .select(`
        *,
        country:countries!inner(
          id,
          country_code,
          country_name
        )
      `)
      .eq('location_code', locationCode)
      .maybeSingle();

    if (error) {
      console.error('Error fetching location:', error);
      return null;
    }

    return data as any;
  } catch (error) {
    console.error('Unexpected error fetching location:', error);
    return null;
  }
}

// Get multiple locations by codes (for bulk loading in forms)
export async function getLocationsByCodes(locationCodes: string[]): Promise<Location[]> {
  if (!locationCodes || locationCodes.length === 0) {
    return [];
  }

  const supabase = getSupabaseServerClient();
  
  try {
    const { data, error } = await supabase
      .from('locations')
      .select(`
        *,
        country:countries!inner(
          id,
          country_code,
          country_name
        )
      `)
      .in('location_code', locationCodes);

    if (error) {
      console.error('Error fetching locations:', error);
      return [];
    }

    return (data || []) as any;
  } catch (error) {
    console.error('Unexpected error fetching locations:', error);
    return [];
  }
}

// Search for port locations specifically
export async function searchPorts({
  search = '',
  limit = 50,
}: {
  search?: string;
  limit?: number;
}): Promise<Location[]> {
  const { locations } = await searchLocations({
    search,
    locationType: 'PORT',
    limit,
  });
  
  return locations;
}

// Search for airport locations specifically
export async function searchAirports({
  search = '',
  limit = 50,
}: {
  search?: string;
  limit?: number;
}): Promise<Location[]> {
  const { locations } = await searchLocations({
    search,
    locationType: 'AIRPORT',
    limit,
  });
  
  return locations;
}

// Get preferred locations for an account (from LSP profile)
export async function getAccountPreferredLocations(
  accountId: string
): Promise<Location[]> {
  const supabase = getSupabaseServerClient();
  
  try {
    // First check if this is an LSP account and get their primary ports
    const { data: lspProfile } = await supabase
      .from('lsp_profiles')
      .select('primary_ports')
      .eq('account_id', accountId)
      .single();

    if (!lspProfile || !lspProfile.primary_ports || lspProfile.primary_ports.length === 0) {
      return [];
    }

    // Get the location details for these ports
    const { data: locations, error } = await supabase
      .from('locations')
      .select(`
        *,
        country:countries!inner(
          id,
          country_code,
          country_name
        )
      `)
      .in('location_code', lspProfile.primary_ports)
      .eq('is_active', true)
      .order('location_code');

    if (error) {
      console.error('Error fetching preferred locations:', error);
      return [];
    }

    return (locations || []) as any;
  } catch (error) {
    console.error('Error getting account preferred locations:', error);
    return [];
  }
}

// Get all countries for dropdown
export async function getCountries(): Promise<Array<{
  id: string;
  country_code: string;
  country_name: string;
}>> {
  const supabase = getSupabaseServerClient();

  try {
    const { data, error } = await supabase
      .from('countries')
      .select('id, country_code, country_name')
      .order('country_name');

    if (error) {
      console.error('Error fetching countries:', error);
      return [];
    }

    return (data || []) as any;
  } catch (error) {
    console.error('Error getting countries:', error);
    return [];
  }
}