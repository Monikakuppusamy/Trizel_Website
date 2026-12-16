'use server';

import { revalidatePath } from 'next/cache';

import { isSuperAdmin } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CreateCountrySchema,
  UpdateCountrySchema,
  DeleteCountrySchema,
  ImportCountriesSchema,
} from '../schema/country-actions.schema';

export interface GetCountriesParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface Country {
  id: string;
  country_code: string;
  country_name: string;
  last_modified: string;
  locations_count?: number;
}

export interface GetCountriesResult {
  countries: Country[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// Get countries with pagination and search
export async function getCountries(params?: GetCountriesParams): Promise<GetCountriesResult> {
  const logger = await getLogger();
  const ctx = { name: 'country-actions', operation: 'getCountries' };

  const page = params?.page ?? 1;
  const pageSize = params?.pageSize ?? 20;
  const search = params?.search ?? '';

  const client = getSupabaseServerClient();

  // Verify admin access
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    logger.warn(ctx, 'Unauthorized access attempt to getCountries');
    return {
      countries: [],
      totalCount: 0,
      page,
      pageSize,
      totalPages: 0
    };
  }

  // Build the query
  let query = client
    .from('countries')
    .select('*', { count: 'exact' });

  // Add search filter if provided
  if (search) {
    query = query.or(`country_code.ilike.%${search}%,country_name.ilike.%${search}%`);
  }

  // Add pagination
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  query = query.order('country_name').range(from, to);

  const { data, error, count } = await query;

  if (error) {
    logger.error({ ...ctx, error }, 'Error fetching countries');
    return {
      countries: [],
      totalCount: 0,
      page,
      pageSize,
      totalPages: 0
    };
  }

  return {
    countries: data || [],
    totalCount: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize)
  };
}

// Get all countries (for dropdowns)
export async function getAllCountries() {
  const logger = await getLogger();
  const ctx = { name: 'country-actions', operation: 'getAllCountries' };

  const client = getSupabaseServerClient();

  // Verify admin access
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    logger.warn(ctx, 'Unauthorized access attempt to getAllCountries');
    return [];
  }

  const { data, error } = await client
    .from('countries')
    .select('id, country_code, country_name')
    .order('country_name');

  if (error) {
    logger.error({ ...ctx, error }, 'Error fetching countries');
    return [];
  }

  return data || [];
}

// Get country by ID
export async function getCountryById(id: string) {
  const logger = await getLogger();
  const ctx = { name: 'country-actions', operation: 'getCountryById', countryId: id };

  const client = getSupabaseServerClient();

  // Verify admin access
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    logger.warn(ctx, 'Unauthorized access attempt to getCountryById');
    return null;
  }

  const { data, error } = await client
    .from('countries')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    logger.error({ ...ctx, error }, 'Error fetching country');
    return null;
  }

  return data;
}

// Create country action
export const createCountryAction = enhanceAction(
  async (data) => {
    const logger = await getLogger();
    const ctx = { name: 'country-actions', operation: 'createCountry' };

    const client = getSupabaseServerClient();

    // CRITICAL: Validate admin status
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      logger.warn(ctx, 'Unauthorized create country attempt');
      return { success: false, error: 'Unauthorized: Admin access required' };
    }

    const adminClient = getSupabaseServerAdminClient();

    // Check if country code already exists
    const { data: existing } = await adminClient
      .from('countries')
      .select('id')
      .eq('country_code', data.country_code.toUpperCase())
      .single();

    if (existing) {
      return {
        success: false,
        error: `Country with code ${data.country_code} already exists`,
      };
    }

    const { error } = await adminClient
      .from('countries')
      .insert({
        country_code: data.country_code.toUpperCase(),
        country_name: data.country_name,
      });

    if (error) {
      logger.error({ ...ctx, error }, 'Error creating country');
      return {
        success: false,
        error: error.message,
      };
    }

    logger.info({ ...ctx, countryCode: data.country_code }, 'Country created successfully');
    revalidatePath('/admin/countries');
    return { success: true };
  },
  {
    auth: true,
    schema: CreateCountrySchema,
  }
);

// Update country action
export const updateCountryAction = enhanceAction(
  async (data) => {
    const logger = await getLogger();
    const ctx = { name: 'country-actions', operation: 'updateCountry', countryId: data.id };

    const client = getSupabaseServerClient();

    // CRITICAL: Validate admin status
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      logger.warn(ctx, 'Unauthorized update country attempt');
      return { success: false, error: 'Unauthorized: Admin access required' };
    }

    const adminClient = getSupabaseServerAdminClient();

    const updateData: Record<string, unknown> = {};
    if (data.country_code !== undefined) {
      // Check if country code already exists (for different country)
      const { data: existing } = await adminClient
        .from('countries')
        .select('id')
        .eq('country_code', data.country_code.toUpperCase())
        .neq('id', data.id)
        .single();

      if (existing) {
        return {
          success: false,
          error: `Country with code ${data.country_code} already exists`,
        };
      }
      updateData.country_code = data.country_code.toUpperCase();
    }
    if (data.country_name !== undefined) updateData.country_name = data.country_name;
    updateData.last_modified = new Date().toISOString();

    const { error } = await adminClient
      .from('countries')
      .update(updateData)
      .eq('id', data.id);

    if (error) {
      logger.error({ ...ctx, error }, 'Error updating country');
      return {
        success: false,
        error: error.message,
      };
    }

    logger.info(ctx, 'Country updated successfully');
    revalidatePath('/admin/countries');
    return { success: true };
  },
  {
    auth: true,
    schema: UpdateCountrySchema,
  }
);

// Delete country action
export const deleteCountryAction = enhanceAction(
  async (data) => {
    const logger = await getLogger();
    const ctx = { name: 'country-actions', operation: 'deleteCountry', countryId: data.id };

    const client = getSupabaseServerClient();

    // CRITICAL: Validate admin status
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      logger.warn(ctx, 'Unauthorized delete country attempt');
      return { success: false, error: 'Unauthorized: Admin access required' };
    }

    const adminClient = getSupabaseServerAdminClient();

    // Check if country has associated locations
    const { count } = await adminClient
      .from('locations')
      .select('*', { count: 'exact', head: true })
      .eq('country_id', data.id);

    if (count && count > 0) {
      return {
        success: false,
        error: `Cannot delete country: ${count} location(s) are associated with it. Remove or reassign locations first.`,
      };
    }

    const { error } = await adminClient
      .from('countries')
      .delete()
      .eq('id', data.id);

    if (error) {
      logger.error({ ...ctx, error }, 'Error deleting country');
      return {
        success: false,
        error: error.message,
      };
    }

    logger.info(ctx, 'Country deleted successfully');
    revalidatePath('/admin/countries');
    return { success: true };
  },
  {
    auth: true,
    schema: DeleteCountrySchema,
  }
);

// Import countries action
export const importCountriesAction = enhanceAction(
  async (data) => {
    const logger = await getLogger();
    const ctx = { name: 'country-actions', operation: 'importCountries' };

    const client = getSupabaseServerClient();

    // CRITICAL: Validate admin status
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      logger.warn(ctx, 'Unauthorized import countries attempt');
      return { success: false, error: 'Unauthorized: Admin access required' };
    }

    const adminClient = getSupabaseServerAdminClient();

    // Get existing country codes to avoid duplicates
    const { data: existingCountries } = await adminClient
      .from('countries')
      .select('country_code');

    const existingCodes = new Set(
      existingCountries?.map(c => c.country_code.toUpperCase()) || []
    );

    // Filter out duplicates
    const countriesToInsert = data.countries
      .filter(country => !existingCodes.has(country.country_code.toUpperCase()))
      .map(country => ({
        country_code: country.country_code.toUpperCase(),
        country_name: country.country_name,
      }));

    if (countriesToInsert.length === 0) {
      return {
        success: false,
        error: 'No new countries to import. All country codes already exist.',
      };
    }

    const { error } = await adminClient
      .from('countries')
      .insert(countriesToInsert);

    if (error) {
      logger.error({ ...ctx, error }, 'Error importing countries');
      return {
        success: false,
        error: error.message,
      };
    }

    logger.info({ ...ctx, count: countriesToInsert.length }, 'Countries imported successfully');
    revalidatePath('/admin/countries');
    return {
      success: true,
      count: countriesToInsert.length,
      skipped: data.countries.length - countriesToInsert.length,
    };
  },
  {
    auth: true,
    schema: ImportCountriesSchema,
  }
);

// Export countries for CSV
export async function exportCountries() {
  const logger = await getLogger();
  const ctx = { name: 'country-actions', operation: 'exportCountries' };

  const client = getSupabaseServerClient();

  // Verify admin access
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    logger.warn(ctx, 'Unauthorized access attempt to exportCountries');
    return [];
  }

  const { data, error } = await client
    .from('countries')
    .select('country_code, country_name')
    .order('country_code');

  if (error) {
    logger.error({ ...ctx, error }, 'Error exporting countries');
    return [];
  }

  return data || [];
}
