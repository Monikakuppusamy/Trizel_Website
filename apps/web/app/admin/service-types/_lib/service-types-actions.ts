'use server';

import { revalidatePath } from 'next/cache';
import { cache } from 'react';

import { adminAction } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { 
  CreateServiceTypeSchema, 
  UpdateServiceTypeSchema, 
  DeleteServiceTypeSchema,
  BulkImportServiceTypesSchema
} from './schema/service-types-actions.schema';

export interface ServiceType {
  id: string;
  service_type: string;
  description: string | null;
  created_at: string;
  last_modified: string;
}

export const getServiceTypes = cache(async (): Promise<ServiceType[]> => {
  const supabase = getSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('service_types')
    .select('*')
    .order('service_type');
  
  if (error) {
    throw new Error(`Failed to fetch service types: ${error.message}`);
  }
  
  return data as ServiceType[];
});

export const createServiceTypeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('service_types')
        .insert({
          service_type: data.service_type,
          description: data.description || null,
        });
      
      if (error) {
        throw new Error(`Failed to create service type: ${error.message}`);
      }
      
      revalidatePath('/admin/service-types');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: CreateServiceTypeSchema,
    }
  )
);

export const updateServiceTypeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('service_types')
        .update({
          service_type: data.service_type,
          description: data.description || null,
          last_modified: new Date().toISOString(),
        })
        .eq('id', data.id);
      
      if (error) {
        throw new Error(`Failed to update service type: ${error.message}`);
      }
      
      revalidatePath('/admin/service-types');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: UpdateServiceTypeSchema,
    }
  )
);

export const deleteServiceTypeAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      const { error } = await supabase
        .from('service_types')
        .delete()
        .eq('id', data.id);
      
      if (error) {
        throw new Error(`Failed to delete service type: ${error.message}`);
      }
      
      revalidatePath('/admin/service-types');
      
      return {
        success: true,
      };
    },
    {
      auth: true,
      schema: DeleteServiceTypeSchema,
    }
  )
);

export const bulkImportServiceTypesAction = adminAction(
  enhanceAction(
    async (data) => {
      const supabase = getSupabaseServerClient();
      
      // Get existing service types to avoid duplicates
      const { data: existingServiceTypes } = await supabase
        .from('service_types')
        .select('service_type');
      
      const existingTypes = new Set(existingServiceTypes?.map(st => st.service_type.toLowerCase()) || []);
      
      // Filter out duplicates (case insensitive)
      const newServiceTypes = data.serviceTypes.filter(st => 
        !existingTypes.has(st.service_type.toLowerCase())
      );
      
      if (newServiceTypes.length === 0) {
        throw new Error('All service types already exist in the database');
      }
      
      // Insert new service types
      const { error } = await supabase
        .from('service_types')
        .insert(newServiceTypes.map(st => ({
          service_type: st.service_type,
          description: st.description || null,
        })));
      
      if (error) {
        throw new Error(`Failed to import service types: ${error.message}`);
      }
      
      revalidatePath('/admin/service-types');
      
      const skippedCount = data.serviceTypes.length - newServiceTypes.length;
      
      return {
        success: true,
        imported: newServiceTypes.length,
        skipped: skippedCount,
        message: `Successfully imported ${newServiceTypes.length} service types${skippedCount > 0 ? ` (${skippedCount} duplicates skipped)` : ''}`,
      };
    },
    {
      auth: true,
      schema: BulkImportServiceTypesSchema,
    }
  )
); 