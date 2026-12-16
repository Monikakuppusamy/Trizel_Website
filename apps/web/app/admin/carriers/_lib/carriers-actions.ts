'use server';

import { revalidatePath } from 'next/cache';
import { cache } from 'react';

import { adminAction } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CreateCarrierSchema,
  UpdateCarrierSchema,
  DeleteCarrierSchema,
  BulkImportCarriersSchema,
} from './schema/carriers-actions.schema';

export interface Carrier {
  id: string;
  carrier_code: string;
  carrier_name: string;
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface GetCarriersParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
}

export interface GetCarriersResult {
  carriers: Carrier[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const getCarriers = cache(async (params?: GetCarriersParams): Promise<GetCarriersResult> => {
  const page = params?.page ?? 1;
  const pageSize = params?.pageSize ?? 20;
  const search = params?.search ?? '';
  const status = params?.status ?? 'active';

  const supabase = getSupabaseServerClient();

  // Build the query
  let query = supabase.from('carriers').select('*', { count: 'exact' });

  // Filter by status
  query = query.eq('status', status);

  // Add search filter if provided
  if (search) {
    query = query.or(`carrier_code.ilike.%${search}%,carrier_name.ilike.%${search}%`);
  }
  
  // Add pagination
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  
  query = query.order('carrier_name').range(from, to);
  
  const { data, error, count } = await query;
  
  if (error) {
    throw new Error(`Failed to fetch carriers: ${error.message}`);
  }
  
  // Map last_modified to updated_at for consistency
  const carriers = (data || []).map(carrier => ({
    ...carrier,
    updated_at: carrier.last_modified,
    description: carrier.description || undefined
  })) as Carrier[];
  
  return {
    carriers,
    totalCount: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize)
  };
});

// Keep the old function for backward compatibility
export const getAllCarriers = cache(async (): Promise<Carrier[]> => {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('carriers')
    .select('*')
    .order('carrier_name');
  if (error) {
    throw new Error(`Failed to fetch carriers: ${error.message}`);
  }
  // Map last_modified to updated_at for consistency
  return data.map(carrier => ({
    ...carrier,
    updated_at: carrier.last_modified,
    description: carrier.description || undefined
  })) as Carrier[];
});

export const createCarrierAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      // Check uniqueness - only check carrier_code
      const { data: existing } = await supabase
        .from('carriers')
        .select('id')
        .eq('carrier_code', data.carrier_code)
        .maybeSingle();
      if (existing) {
        throw new Error('Carrier code already exists');
      }
      const { error } = await supabase
        .from('carriers')
        .insert({
          carrier_code: data.carrier_code,
          carrier_name: data.carrier_name,
          description: data.description,
        });
      if (error) {
        throw new Error(`Failed to create carrier: ${error.message}`);
      }
      revalidatePath('/admin/carriers');
      return { success: true };
    },
    {
      auth: true,
      schema: CreateCarrierSchema,
    }
  )
);

export const updateCarrierAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      // Check uniqueness (excluding current) - only check carrier_code
      const { data: existing } = await supabase
        .from('carriers')
        .select('id')
        .eq('carrier_code', data.carrier_code)
        .neq('id', data.id)
        .maybeSingle();
      if (existing) {
        throw new Error('Carrier code already exists');
      }
      const { error } = await supabase
        .from('carriers')
        .update({
          carrier_code: data.carrier_code,
          carrier_name: data.carrier_name,
          description: data.description,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);
      if (error) {
        throw new Error(`Failed to update carrier: ${error.message}`);
      }
      revalidatePath('/admin/carriers');
      return { success: true };
    },
    {
      auth: true,
      schema: UpdateCarrierSchema,
    }
  )
);

export const deleteCarrierAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      const { error } = await supabase
        .from('carriers')
        .delete()
        .eq('id', data.id);
      if (error) {
        throw new Error(`Failed to delete carrier: ${error.message}`);
      }
      revalidatePath('/admin/carriers');
      return { success: true };
    },
    {
      auth: true,
      schema: DeleteCarrierSchema,
    }
  )
);

export const bulkImportCarriersAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      // Get existing codes only
      const { data: existingCarriers } = await supabase
        .from('carriers')
        .select('carrier_code');
      const existingCodes = new Set(existingCarriers?.map(c => c.carrier_code) || []);
      // Filter out duplicates based on carrier_code only
      const newCarriers = data.carriers.filter(c =>
        !existingCodes.has(c.carrier_code)
      );
      if (newCarriers.length === 0) {
        throw new Error('All carriers already exist in the database');
      }
      
      // Process in batches of 1000 to handle large datasets
      const BATCH_SIZE = 1000;
      let totalImported = 0;
      const errors: string[] = [];
      
      for (let i = 0; i < newCarriers.length; i += BATCH_SIZE) {
        const batch = newCarriers.slice(i, i + BATCH_SIZE);
        const { error } = await supabase
          .from('carriers')
          .insert(batch.map(c => ({
            carrier_code: c.carrier_code,
            carrier_name: c.carrier_name,
            description: c.description,
          })));
        
        if (error) {
          // Log batch error but continue with other batches
          errors.push(`Batch ${Math.floor(i / BATCH_SIZE) + 1}: ${error.message}`);
        } else {
          totalImported += batch.length;
        }
      }
      
      if (totalImported === 0 && errors.length > 0) {
        throw new Error(`Failed to import any carriers. Errors: ${errors.join('; ')}`);
      }
      
      revalidatePath('/admin/carriers');
      const skippedCount = data.carriers.length - newCarriers.length;
      const failedCount = newCarriers.length - totalImported;
      
      let message = `Successfully imported ${totalImported} carriers`;
      if (skippedCount > 0) {
        message += ` (${skippedCount} duplicates skipped)`;
      }
      if (failedCount > 0) {
        message += ` (${failedCount} failed)`;
      }
      if (errors.length > 0) {
        message += `. Some batches had errors: ${errors.join('; ')}`;
      }
      
      return {
        success: true,
        imported: totalImported,
        skipped: skippedCount,
        failed: failedCount,
        message,
      };
    },
    {
      auth: true,
      schema: BulkImportCarriersSchema,
    }
  )
); 