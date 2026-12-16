import { z } from 'zod';

export const CreateServiceTypeSchema = z.object({
  service_type: z.string().min(1, 'Service type name is required').max(100),
  description: z.string().optional(),
});

export const UpdateServiceTypeSchema = z.object({
  id: z.string().uuid(),
  service_type: z.string().min(1, 'Service type name is required').max(100),
  description: z.string().optional(),
});

export const DeleteServiceTypeSchema = z.object({
  id: z.string().uuid(),
});

export const BulkImportServiceTypesSchema = z.object({
  serviceTypes: z.array(z.object({
    service_type: z.string().min(1).max(100),
    description: z.string().optional(),
  })).min(1, 'At least one service type is required'),
}); 