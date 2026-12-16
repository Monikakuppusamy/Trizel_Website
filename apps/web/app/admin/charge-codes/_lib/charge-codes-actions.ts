'use server';

import { revalidatePath } from 'next/cache';
import { cache } from 'react';

import { adminAction } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { 
  CreateChargeCodeSchema, 
  UpdateChargeCodeSchema, 
  DeleteChargeCodeSchema,
  BulkImportChargeCodesSchema
} from './schema/charge-codes-actions.schema';

export interface ChargeCode {
  id: string;
  charge_code: number;
  charge_name: string;
  description: string;
  segment: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export const getChargeCodes = cache(async (): Promise<ChargeCode[]> => {
  const supabase = getSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('charge_codes')
    .select('*')
    .order('charge_code');
  
  if (error) {
    throw new Error(`Failed to fetch charge codes: ${error.message}`);
  }
  
  return data as ChargeCode[];
});

export const createChargeCodeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      // Check if charge code already exists
      const { data: existing } = await supabase
        .from('charge_codes')
        .select('id')
        .eq('charge_code', data.charge_code)
        .single();
      
      if (existing) {
        throw new Error(`Charge code ${data.charge_code} already exists`);
      }
      
      const { error } = await supabase
        .from('charge_codes')
        .insert({
          charge_code: data.charge_code,
          charge_name: data.charge_name,
          description: data.description,
          segment: data.segment,
          category: data.category,
        });
      
      if (error) {
        throw new Error(`Failed to create charge code: ${error.message}`);
      }
      
      revalidatePath('/admin/charge-codes');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: CreateChargeCodeSchema,
    }
  )
);

export const updateChargeCodeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      // Check if charge code already exists (excluding current record)
      const { data: existing } = await supabase
        .from('charge_codes')
        .select('id')
        .eq('charge_code', data.charge_code)
        .neq('id', data.id)
        .single();
      
      if (existing) {
        throw new Error(`Charge code ${data.charge_code} already exists`);
      }
      
      const { error } = await supabase
        .from('charge_codes')
        .update({
          charge_code: data.charge_code,
          charge_name: data.charge_name,
          description: data.description,
          segment: data.segment,
          category: data.category,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);
      
      if (error) {
        throw new Error(`Failed to update charge code: ${error.message}`);
      }
      
      revalidatePath('/admin/charge-codes');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: UpdateChargeCodeSchema,
    }
  )
);

export const deleteChargeCodeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('charge_codes')
        .delete()
        .eq('id', data.id);
      
      if (error) {
        throw new Error(`Failed to delete charge code: ${error.message}`);
      }
      
      revalidatePath('/admin/charge-codes');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: DeleteChargeCodeSchema,
    }
  )
);

export const bulkImportChargeCodesAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      // Get existing charge codes to avoid duplicates
      const { data: existingChargeCodes } = await supabase
        .from('charge_codes')
        .select('charge_code');
      
      const existingCodes = new Set(existingChargeCodes?.map(cc => cc.charge_code) || []);
      
      // Filter out duplicates
      const newChargeCodes = data.chargeCodes.filter(cc => !existingCodes.has(cc.charge_code));
      
      if (newChargeCodes.length === 0) {
        throw new Error('All charge codes already exist in the database');
      }
      
      // Insert new charge codes
      const { error } = await supabase
        .from('charge_codes')
        .insert(newChargeCodes.map(cc => ({
          charge_code: cc.charge_code,
          charge_name: cc.charge_name,
          description: cc.description,
          segment: cc.segment,
          category: cc.category,
        })));
      
      if (error) {
        throw new Error(`Failed to import charge codes: ${error.message}`);
      }
      
      revalidatePath('/admin/charge-codes');
      
      const skippedCount = data.chargeCodes.length - newChargeCodes.length;
      
      return {
        success: true,
        imported: newChargeCodes.length,
        skipped: skippedCount,
        message: `Successfully imported ${newChargeCodes.length} charge codes${skippedCount > 0 ? ` (${skippedCount} duplicates skipped)` : ''}`,
      };
    },
    {
      auth: true,
      schema: BulkImportChargeCodesSchema,
    }
  )
); 