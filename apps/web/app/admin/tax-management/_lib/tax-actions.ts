'use server';

import { revalidatePath } from 'next/cache';
import { cache } from 'react';

import { adminAction } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CreateJurisdictionSchema,
  UpdateJurisdictionSchema,
  ToggleJurisdictionSchema,
  DeleteJurisdictionSchema,
  CreateTaxTypeSchema,
  UpdateTaxTypeSchema,
  ToggleTaxTypeSchema,
  DeleteTaxTypeSchema,
} from './schema/tax-schemas';

// ======================
// Data Fetching Functions
// ======================

export const getTaxJurisdictions = cache(async () => {
  const supabase = getSupabaseServerClient();

  const { data, error } = await supabase
    .from('tax_jurisdictions')
    .select('*')
    .order('code');

  if (error) {
    throw new Error(`Failed to fetch tax jurisdictions: ${error.message}`);
  }

  return data;
});

export const getTaxTypes = cache(async () => {
  const supabase = getSupabaseServerClient();

  const { data, error } = await supabase
    .from('tax_types')
    .select(
      `
      *,
      jurisdiction:tax_jurisdictions(id, code, name)
    `
    )
    .order('code');

  if (error) {
    throw new Error(`Failed to fetch tax types: ${error.message}`);
  }

  return data;
});

export const getTaxTypesWithJurisdictionCount = cache(async () => {
  const supabase = getSupabaseServerClient();

  // Get jurisdictions with count of tax types
  const { data: jurisdictions, error: jurisdictionsError } = await supabase
    .from('tax_jurisdictions')
    .select('*')
    .order('code');

  if (jurisdictionsError) {
    throw new Error(
      `Failed to fetch jurisdictions: ${jurisdictionsError.message}`
    );
  }

  const { data: taxTypes, error: taxTypesError } = await supabase
    .from('tax_types')
    .select('jurisdiction_id');

  if (taxTypesError) {
    throw new Error(`Failed to fetch tax types: ${taxTypesError.message}`);
  }

  // Count tax types per jurisdiction
  const taxTypeCountMap = taxTypes.reduce(
    (acc, tt) => {
      acc[tt.jurisdiction_id] = (acc[tt.jurisdiction_id] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  return jurisdictions.map((j) => ({
    ...j,
    tax_types_count: taxTypeCountMap[j.id] || 0,
  }));
});

// ======================
// Jurisdiction Actions
// ======================

export const createJurisdictionAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();

      // Check if code already exists
      const { data: existing } = await supabase
        .from('tax_jurisdictions')
        .select('id')
        .eq('code', data.code)
        .single();

      if (existing) {
        throw new Error(`Jurisdiction code ${data.code} already exists`);
      }

      const { error } = await supabase.from('tax_jurisdictions').insert({
        code: data.code,
        name: data.name,
        is_active: true,
      });

      if (error) {
        throw new Error(`Failed to create jurisdiction: ${error.message}`);
      }

      revalidatePath('/admin/tax-management');

      return { success: true };
    },
    {
      auth: true,
      schema: CreateJurisdictionSchema,
    }
  )
);

export const updateJurisdictionAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();

      // Check if code already exists (excluding current record)
      const { data: existing } = await supabase
        .from('tax_jurisdictions')
        .select('id')
        .eq('code', data.code)
        .neq('id', data.id)
        .single();

      if (existing) {
        throw new Error(`Jurisdiction code ${data.code} already exists`);
      }

      const { error } = await supabase
        .from('tax_jurisdictions')
        .update({
          code: data.code,
          name: data.name,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);

      if (error) {
        throw new Error(`Failed to update jurisdiction: ${error.message}`);
      }

      revalidatePath('/admin/tax-management');

      return { success: true };
    },
    {
      auth: true,
      schema: UpdateJurisdictionSchema,
    }
  )
);

export const toggleJurisdictionAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();

      const { error } = await supabase
        .from('tax_jurisdictions')
        .update({
          is_active: data.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);

      if (error) {
        throw new Error(`Failed to toggle jurisdiction: ${error.message}`);
      }

      revalidatePath('/admin/tax-management');

      return { success: true };
    },
    {
      auth: true,
      schema: ToggleJurisdictionSchema,
    }
  )
);

export const deleteJurisdictionAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();

      // Check if jurisdiction has tax types
      const { data: taxTypes } = await supabase
        .from('tax_types')
        .select('id')
        .eq('jurisdiction_id', data.id)
        .limit(1);

      if (taxTypes && taxTypes.length > 0) {
        throw new Error(
          'Cannot delete jurisdiction with existing tax types. Delete the tax types first.'
        );
      }

      const { error } = await supabase
        .from('tax_jurisdictions')
        .delete()
        .eq('id', data.id);

      if (error) {
        throw new Error(`Failed to delete jurisdiction: ${error.message}`);
      }

      revalidatePath('/admin/tax-management');

      return { success: true };
    },
    {
      auth: true,
      schema: DeleteJurisdictionSchema,
    }
  )
);

// ======================
// Tax Type Actions
// ======================

export const createTaxTypeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();

      // Check if code already exists for this jurisdiction
      const { data: existing } = await supabase
        .from('tax_types')
        .select('id')
        .eq('jurisdiction_id', data.jurisdiction_id)
        .eq('code', data.code)
        .single();

      if (existing) {
        throw new Error(
          `Tax type code ${data.code} already exists for this jurisdiction`
        );
      }

      const { error } = await supabase.from('tax_types').insert({
        jurisdiction_id: data.jurisdiction_id,
        code: data.code,
        name: data.name,
        description: data.description || null,
        default_rate: data.default_rate,
        is_active: true,
      });

      if (error) {
        throw new Error(`Failed to create tax type: ${error.message}`);
      }

      revalidatePath('/admin/tax-management');

      return { success: true };
    },
    {
      auth: true,
      schema: CreateTaxTypeSchema,
    }
  )
);

export const updateTaxTypeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();

      // Check if code already exists for this jurisdiction (excluding current)
      const { data: existing } = await supabase
        .from('tax_types')
        .select('id')
        .eq('jurisdiction_id', data.jurisdiction_id)
        .eq('code', data.code)
        .neq('id', data.id)
        .single();

      if (existing) {
        throw new Error(
          `Tax type code ${data.code} already exists for this jurisdiction`
        );
      }

      const { error } = await supabase
        .from('tax_types')
        .update({
          jurisdiction_id: data.jurisdiction_id,
          code: data.code,
          name: data.name,
          description: data.description || null,
          default_rate: data.default_rate,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);

      if (error) {
        throw new Error(`Failed to update tax type: ${error.message}`);
      }

      revalidatePath('/admin/tax-management');

      return { success: true };
    },
    {
      auth: true,
      schema: UpdateTaxTypeSchema,
    }
  )
);

export const toggleTaxTypeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();

      const { error } = await supabase
        .from('tax_types')
        .update({
          is_active: data.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);

      if (error) {
        throw new Error(`Failed to toggle tax type: ${error.message}`);
      }

      revalidatePath('/admin/tax-management');

      return { success: true };
    },
    {
      auth: true,
      schema: ToggleTaxTypeSchema,
    }
  )
);

export const deleteTaxTypeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();

      // Check if tax type is in use
      const { data: accountRates } = await supabase
        .from('account_tax_rates')
        .select('id')
        .eq('tax_type_id', data.id)
        .limit(1);

      if (accountRates && accountRates.length > 0) {
        throw new Error(
          'Cannot delete tax type that is in use by account tax rates'
        );
      }

      const { error } = await supabase
        .from('tax_types')
        .delete()
        .eq('id', data.id);

      if (error) {
        throw new Error(`Failed to delete tax type: ${error.message}`);
      }

      revalidatePath('/admin/tax-management');

      return { success: true };
    },
    {
      auth: true,
      schema: DeleteTaxTypeSchema,
    }
  )
);
