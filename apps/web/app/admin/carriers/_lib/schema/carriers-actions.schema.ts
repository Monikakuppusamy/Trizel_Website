import { z } from 'zod';

export const CreateCarrierSchema = z.object({
  carrier_code: z.string().min(2, 'Carrier code is required'),
  carrier_name: z.string().min(2, 'Carrier name is required'),
  description: z.string().optional(),
});

export const UpdateCarrierSchema = z.object({
  id: z.string().uuid(),
  carrier_code: z.string().min(2, 'Carrier code is required'),
  carrier_name: z.string().min(2, 'Carrier name is required'),
  description: z.string().optional(),
});

export const DeleteCarrierSchema = z.object({
  id: z.string().uuid(),
});

export const BulkImportCarriersSchema = z.object({
  carriers: z.array(z.object({
    carrier_code: z.string().min(2),
    carrier_name: z.string().min(2),
    description: z.string().optional(),
  })).min(1, 'At least one carrier is required'),
}); 