'use server';

import { revalidatePath } from 'next/cache';
import { cache } from 'react';

import { adminAction } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { 
  CreateContainerSizeSchema, 
  UpdateContainerSizeSchema, 
  DeleteContainerSizeSchema,
  BulkImportContainerSizesSchema,
  CreateUOMSchema,
  UpdateUOMSchema,
  DeleteUOMSchema,
  BulkImportUOMSchema
} from './schema/uom-actions.schema';

// Interface definitions
export interface ContainerSize {
  id: string;
  size_code: string;
  description: string;
  length_feet: number | null;
  width_feet: number | null;
  height_feet: number | null;
  teu_factor: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UnitOfMeasurement {
  id: string;
  uom_code: string;
  uom_name: string;
  description: string | null;
  uom_type: 'CONTAINER' | 'VOLUME' | 'WEIGHT' | 'DIMENSION' | 'PIECE' | 'TIME' | 'PERCENTAGE';
  base_unit: string | null;
  conversion_factor: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// Container Size Actions
export const getContainerSizes = cache(async (): Promise<ContainerSize[]> => {
  const supabase = getSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('container_sizes')
    .select('*')
    .order('size_code');
  
  if (error) {
    throw new Error(`Failed to fetch container sizes: ${error.message}`);
  }
  
  return data as ContainerSize[];
});

export const createContainerSizeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('container_sizes')
        .insert({
          size_code: data.size_code.toUpperCase(),
          description: data.description,
          length_feet: data.length_feet || null,
          width_feet: data.width_feet || 8, // Default standard width
          height_feet: data.height_feet || null,
          teu_factor: data.teu_factor || 1.0,
        });
      
      if (error) {
        throw new Error(`Failed to create container size: ${error.message}`);
      }
      
      revalidatePath('/admin/uom-management');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: CreateContainerSizeSchema,
    }
  )
);

export const updateContainerSizeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('container_sizes')
        .update({
          size_code: data.size_code.toUpperCase(),
          description: data.description,
          length_feet: data.length_feet || null,
          width_feet: data.width_feet || null,
          height_feet: data.height_feet || null,
          teu_factor: data.teu_factor || null,
          is_active: data.is_active ?? true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);
      
      if (error) {
        throw new Error(`Failed to update container size: ${error.message}`);
      }
      
      revalidatePath('/admin/uom-management');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: UpdateContainerSizeSchema,
    }
  )
);

export const deleteContainerSizeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('container_sizes')
        .delete()
        .eq('id', data.id);
      
      if (error) {
        throw new Error(`Failed to delete container size: ${error.message}`);
      }
      
      revalidatePath('/admin/uom-management');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: DeleteContainerSizeSchema,
    }
  )
);

// Units of Measurement Actions
export const getUnitsOfMeasurement = cache(async (): Promise<UnitOfMeasurement[]> => {
  const supabase = getSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('units_of_measurement')
    .select('*')
    .order('uom_type, uom_code');
  
  if (error) {
    throw new Error(`Failed to fetch units of measurement: ${error.message}`);
  }
  
  return data as UnitOfMeasurement[];
});

export const createUOMAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('units_of_measurement')
        .insert({
          uom_code: data.uom_code.toUpperCase(),
          uom_name: data.uom_name,
          description: data.description || null,
          uom_type: data.uom_type,
          base_unit: data.base_unit?.toUpperCase() || null,
          conversion_factor: data.conversion_factor || 1.0,
        });
      
      if (error) {
        throw new Error(`Failed to create unit of measurement: ${error.message}`);
      }
      
      revalidatePath('/admin/uom-management');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: CreateUOMSchema,
    }
  )
);

export const updateUOMAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('units_of_measurement')
        .update({
          uom_code: data.uom_code.toUpperCase(),
          uom_name: data.uom_name,
          description: data.description || null,
          uom_type: data.uom_type,
          base_unit: data.base_unit?.toUpperCase() || null,
          conversion_factor: data.conversion_factor || null,
          is_active: data.is_active ?? true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.id);
      
      if (error) {
        throw new Error(`Failed to update unit of measurement: ${error.message}`);
      }
      
      revalidatePath('/admin/uom-management');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: UpdateUOMSchema,
    }
  )
);

export const deleteUOMAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('units_of_measurement')
        .delete()
        .eq('id', data.id);
      
      if (error) {
        throw new Error(`Failed to delete unit of measurement: ${error.message}`);
      }
      
      revalidatePath('/admin/uom-management');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: DeleteUOMSchema,
    }
  )
);

// Bulk import actions
export const bulkImportContainerSizesAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      // Get existing container sizes to avoid duplicates
      const { data: existingContainerSizes } = await supabase
        .from('container_sizes')
        .select('size_code');
      
      const existingSizeCodes = new Set(existingContainerSizes?.map(cs => cs.size_code.toUpperCase()) || []);
      
      // Filter out duplicates (case insensitive)
      const newContainerSizes = data.containerSizes.filter(cs => 
        !existingSizeCodes.has(cs.size_code.toUpperCase())
      );
      
      if (newContainerSizes.length === 0) {
        throw new Error('All container sizes already exist in the database');
      }
      
      // Insert new container sizes
      const { error } = await supabase
        .from('container_sizes')
        .insert(newContainerSizes.map(cs => ({
          size_code: cs.size_code.toUpperCase(),
          description: cs.description,
          length_feet: cs.length_feet || null,
          width_feet: cs.width_feet || 8,
          height_feet: cs.height_feet || null,
          teu_factor: cs.teu_factor || 1.0,
        })));
      
      if (error) {
        throw new Error(`Failed to import container sizes: ${error.message}`);
      }
      
      revalidatePath('/admin/uom-management');
      
      const skippedCount = data.containerSizes.length - newContainerSizes.length;
      
      return {
        success: true,
        imported: newContainerSizes.length,
        skipped: skippedCount,
        message: `Successfully imported ${newContainerSizes.length} container sizes${skippedCount > 0 ? ` (${skippedCount} duplicates skipped)` : ''}`,
      };
    },
    {
      auth: true,
      schema: BulkImportContainerSizesSchema,
    }
  )
);

export const bulkImportUOMAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      // Get existing UOMs to avoid duplicates
      const { data: existingUOMs } = await supabase
        .from('units_of_measurement')
        .select('uom_code');
      
      const existingUOMCodes = new Set(existingUOMs?.map(uom => uom.uom_code.toUpperCase()) || []);
      
      // Filter out duplicates (case insensitive)
      const newUOMs = data.unitsOfMeasurement.filter(uom => 
        !existingUOMCodes.has(uom.uom_code.toUpperCase())
      );
      
      if (newUOMs.length === 0) {
        throw new Error('All units of measurement already exist in the database');
      }
      
      // Insert new UOMs
      const { error } = await supabase
        .from('units_of_measurement')
        .insert(newUOMs.map(uom => ({
          uom_code: uom.uom_code.toUpperCase(),
          uom_name: uom.uom_name,
          description: uom.description || null,
          uom_type: uom.uom_type,
          base_unit: uom.base_unit?.toUpperCase() || null,
          conversion_factor: uom.conversion_factor || 1.0,
        })));
      
      if (error) {
        throw new Error(`Failed to import units of measurement: ${error.message}`);
      }
      
      revalidatePath('/admin/uom-management');
      
      const skippedCount = data.unitsOfMeasurement.length - newUOMs.length;
      
      return {
        success: true,
        imported: newUOMs.length,
        skipped: skippedCount,
        message: `Successfully imported ${newUOMs.length} units of measurement${skippedCount > 0 ? ` (${skippedCount} duplicates skipped)` : ''}`,
      };
    },
    {
      auth: true,
      schema: BulkImportUOMSchema,
    }
  )
);