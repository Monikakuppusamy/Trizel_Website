'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { adminAction } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CreateLocationSchema,
  UpdateLocationSchema,
  DeleteLocationSchema,
  ImportLocationsSchema,
  type CreateLocationInput,
  type UpdateLocationInput,
  type DeleteLocationInput,
  type ImportLocationsInput,
} from '../schema/location-actions.schema';

export interface GetLocationsParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface GetLocationsResult {
  locations: any[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// Get locations with pagination and search
export async function getLocations(params?: GetLocationsParams): Promise<GetLocationsResult> {
  const page = params?.page ?? 1;
  const pageSize = params?.pageSize ?? 20;
  const search = params?.search ?? '';
  
  const client = getSupabaseServerClient();
  
  // Build the query
  let query = client
    .from('locations')
    .select(`
      *,
      country:countries(
        id,
        country_code,
        country_name
      )
    `, { count: 'exact' });
  
  // Add search filter if provided
  if (search) {
    query = query.or(`location_code.ilike.%${search}%,description.ilike.%${search}%,city_name.ilike.%${search}%`);
  }
  
  // Add pagination
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  
  query = query.order('location_code').range(from, to);
  
  const { data, error, count } = await query;

  if (error) {
    console.error('Error fetching locations:', error);
    return {
      locations: [],
      totalCount: 0,
      page,
      pageSize,
      totalPages: 0
    };
  }

  return {
    locations: data || [],
    totalCount: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize)
  };
}

// Get all locations (for backward compatibility)
export async function getAllLocations() {
  const client = getSupabaseServerClient();
  
  const { data, error } = await client
    .from('locations')
    .select(`
      *,
      country:countries(
        id,
        country_code,
        country_name
      )
    `)
    .order('location_code');

  if (error) {
    console.error('Error fetching locations:', error);
    return [];
  }

  return data || [];
}

// Get all countries for dropdown
export async function getCountries() {
  const client = getSupabaseServerClient();
  
  const { data, error } = await client
    .from('countries')
    .select('id, country_code, country_name')
    .order('country_name');

  if (error) {
    console.error('Error fetching countries:', error);
    return [];
  }

  return data || [];
}

// Create location action
export const createLocationAction = adminAction(enhanceAction(
  async (data) => {
    const adminClient = getSupabaseServerAdminClient();
    
    const { error } = await adminClient
      .from('locations')
      .insert({
        location_code: data.location_code,
        description: data.description,
        location_type: data.location_type,
        city_name: data.city_name,
        state_province: data.state_province || null,
        country_id: data.country_id,
        latitude: data.latitude,
        longitude: data.longitude,
        is_active: data.is_active,
      });

    if (error) {
      console.error('Error creating location:', error);
      return {
        success: false,
        error: error.message,
      };
    }

    revalidatePath('/admin/locations');
    return { success: true };
  },
  {
    auth: true,
    schema: CreateLocationSchema,
  }
));

// Update location action
export const updateLocationAction = adminAction(enhanceAction(
  async (data) => {
    const adminClient = getSupabaseServerAdminClient();
    
    const updateData: any = {};
    if (data.location_code !== undefined) updateData.location_code = data.location_code;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.location_type !== undefined) updateData.location_type = data.location_type;
    if (data.city_name !== undefined) updateData.city_name = data.city_name;
    if (data.state_province !== undefined) updateData.state_province = data.state_province || null;
    if (data.country_id !== undefined) updateData.country_id = data.country_id;
    if (data.latitude !== undefined) updateData.latitude = data.latitude;
    if (data.longitude !== undefined) updateData.longitude = data.longitude;
    if (data.is_active !== undefined) updateData.is_active = data.is_active;
    
    const { error } = await adminClient
      .from('locations')
      .update(updateData)
      .eq('id', data.id);

    if (error) {
      console.error('Error updating location:', error);
      return {
        success: false,
        error: error.message,
      };
    }

    revalidatePath('/admin/locations');
    return { success: true };
  },
  {
    auth: true,
    schema: UpdateLocationSchema,
  }
));

// Delete location action
export const deleteLocationAction = adminAction(enhanceAction(
  async (data: DeleteLocationInput) => {
    const adminClient = getSupabaseServerAdminClient();
    
    const { error } = await adminClient
      .from('locations')
      .delete()
      .eq('id', data.id);

    if (error) {
      console.error('Error deleting location:', error);
      return {
        success: false,
        error: error.message,
      };
    }

    revalidatePath('/admin/locations');
    return { success: true };
  },
  {
    auth: true,
    schema: DeleteLocationSchema,
  }
));

// Import locations action
export const importLocationsAction = adminAction(enhanceAction(
  async (data) => {
    const adminClient = getSupabaseServerAdminClient();
    
    // First, get country mappings
    const { data: countries } = await adminClient
      .from('countries')
      .select('id, country_code');
    
    const countryMap = new Map(
      countries?.map(c => [c.country_code, c.id]) || []
    );
    
    // Process locations and ensure all required fields have valid strings
    const locationsToInsert = data.locations
      .filter(location => location.country_code && countryMap.has(location.country_code))
      .map(location => ({
        location_code: location.location_code.toUpperCase(),
        description: location.description,
        location_type: location.location_type,
        city_name: location.city_name,
        state_province: location.state_province || null,
        country_id: countryMap.get(location.country_code) as string,
        latitude: location.latitude ? parseFloat(location.latitude) : null,
        longitude: location.longitude ? parseFloat(location.longitude) : null,
        is_active: location.is_active?.toLowerCase() === 'true',
      }));
    
    if (locationsToInsert.length === 0) {
      return {
        success: false,
        error: 'No valid locations to import. Check country codes.',
      };
    }
    
    // Insert locations in batches
    const { error } = await adminClient
      .from('locations')
      .insert(locationsToInsert as any);

    if (error) {
      console.error('Error importing locations:', error);
      return {
        success: false,
        error: error.message,
      };
    }

    revalidatePath('/admin/locations');
    return { 
      success: true,
      count: locationsToInsert.length,
    };
  },
  {
    auth: true,
    schema: ImportLocationsSchema,
  }
));

// Export locations for CSV
export async function exportLocations() {
  const client = getSupabaseServerClient();
  
  const { data, error } = await client
    .from('locations')
    .select(`
      location_code,
      description,
      location_type,
      city_name,
      state_province,
      country:countries!inner(country_code),
      latitude,
      longitude,
      is_active
    `)
    .order('location_code');

  if (error) {
    console.error('Error exporting locations:', error);
    return [];
  }

  // Flatten the data for CSV export
  return data?.map(location => ({
    location_code: location.location_code,
    description: location.description,
    location_type: location.location_type,
    city_name: location.city_name,
    state_province: location.state_province || '',
    country_code: location.country?.country_code || '',
    latitude: location.latitude || '',
    longitude: location.longitude || '',
    is_active: location.is_active ? 'TRUE' : 'FALSE',
  })) || [];
}

// Get existing country codes for validation
export async function getExistingCountryCodes() {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('countries')
    .select('country_code')
    .order('country_code');

  if (error) {
    console.error('Error fetching country codes:', error);
    return [];
  }

  return data?.map(c => c.country_code) || [];
}

// Create missing countries from parsed UNLOCODE data
export const createMissingCountriesAction = adminAction(enhanceAction(
  async (data: { countries: Array<{ code: string; name: string }> }) => {
    const adminClient = getSupabaseServerAdminClient();

    try {
      // Get existing country codes
      const { data: existing } = await adminClient
        .from('countries')
        .select('country_code');

      const existingSet = new Set(existing?.map(c => c.country_code) || []);

      // Filter to only missing countries
      const missing = data.countries.filter(c => !existingSet.has(c.code));

      if (missing.length === 0) {
        return { success: true, created: 0 };
      }

      const { error } = await adminClient
        .from('countries')
        .insert(
          missing.map(c => ({
            country_code: c.code,
            country_name: c.name,
          }))
        );

      if (error) {
        console.error('Error creating countries:', error);
        return { success: false, error: error.message };
      }

      return { success: true, created: missing.length };
    } catch (error) {
      console.error('Error creating missing countries:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  },
  {
    auth: true,
    schema: z.object({
      countries: z.array(z.object({
        code: z.string().length(2),
        name: z.string().min(1),
      })),
    }),
  }
));

// Import UNLOCODE batch action
export const importUnlocodeBatchAction = adminAction(enhanceAction(
  async (data: { 
    locations: Array<{
      unlocode: string;
      country_code: string;
      location_name: string;
      city_name: string;
      state_province?: string;
      location_type: string;
      latitude?: number;
      longitude?: number;
      is_active: boolean;
    }> 
  }) => {
    const adminClient = getSupabaseServerAdminClient();
    
    try {
      // First, get country mappings
      const { data: countries } = await adminClient
        .from('countries')
        .select('id, country_code');
      
      const countryMap = new Map(
        countries?.map(c => [c.country_code, c.id]) || []
      );
      
      // Process locations
      const locationsToProcess = data.locations
        .filter(loc => countryMap.has(loc.country_code))
        .map(loc => ({
          location_code: loc.unlocode,
          description: loc.location_name,
          location_type: loc.location_type as any,
          city_name: loc.city_name,
          state_province: loc.state_province || null,
          country_id: countryMap.get(loc.country_code) as string,
          latitude: loc.latitude || null,
          longitude: loc.longitude || null,
          is_active: loc.is_active,
        }));
      
      // Deduplicate by location_code (keep last occurrence)
      const deduped = new Map<string, typeof locationsToProcess[0]>();
      for (const loc of locationsToProcess) {
        deduped.set(loc.location_code, loc);
      }
      const uniqueLocations = Array.from(deduped.values());

      if (uniqueLocations.length === 0) {
        return {
          success: false,
          error: 'No valid locations to import',
        };
      }

      let imported = 0;
      let updated = 0;
      let failed = 0;
      const errors: Array<{ unlocode: string; error: string }> = [];

      // Count existing for reporting
      const locationCodes = uniqueLocations.map(l => l.location_code);
      const { data: existingLocations } = await adminClient
        .from('locations')
        .select('location_code')
        .in('location_code', locationCodes);

      const existingCount = existingLocations?.length || 0;

      // Upsert all locations - insert new ones, update existing ones
      const { error: upsertError, count } = await adminClient
        .from('locations')
        .upsert(
          uniqueLocations.map(l => ({
            ...l,
            updated_at: new Date().toISOString(),
          })),
          { onConflict: 'location_code' }
        )
        .select();

      if (upsertError) {
        console.error('Error upserting locations:', upsertError);
        failed += uniqueLocations.length;
        errors.push({
          unlocode: 'batch_upsert',
          error: upsertError.message,
        });
      } else {
        const total = count || uniqueLocations.length;
        updated = Math.min(existingCount, total);
        imported = total - updated;
      }
      
      revalidatePath('/admin/locations');
      
      return {
        success: true,
        imported,
        updated,
        failed,
        errors: errors.length > 0 ? errors : undefined,
      };
    } catch (error) {
      console.error('Unexpected error importing UNLOCODE batch:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred',
      };
    }
  },
  {
    auth: true,
    schema: z.object({
      locations: z.array(z.object({
        unlocode: z.string(),
        country_code: z.string().length(2),
        location_name: z.string(),
        city_name: z.string(),
        state_province: z.string().optional(),
        location_type: z.string(),
        latitude: z.number().optional(),
        longitude: z.number().optional(),
        is_active: z.boolean(),
      }))
    }),
  }
));