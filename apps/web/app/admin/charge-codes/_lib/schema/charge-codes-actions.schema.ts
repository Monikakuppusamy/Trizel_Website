import { z } from 'zod';

export const CreateChargeCodeSchema = z.object({
  charge_code: z.number().int().positive('Charge code must be a positive integer'),
  charge_name: z.string().min(1, 'Charge name is required'),
  description: z.string().min(1, 'Description is required'),
  segment: z.string().min(1, 'Segment is required').max(50),
  category: z.string().min(1, 'Category is required').max(50),
});

export const UpdateChargeCodeSchema = z.object({
  id: z.string().uuid(),
  charge_code: z.number().int().positive('Charge code must be a positive integer'),
  charge_name: z.string().min(1, 'Charge name is required'),
  description: z.string().min(1, 'Description is required'),
  segment: z.string().min(1, 'Segment is required').max(50),
  category: z.string().min(1, 'Category is required').max(50),
});

export const DeleteChargeCodeSchema = z.object({
  id: z.string().uuid(),
});

export const BulkImportChargeCodesSchema = z.object({
  chargeCodes: z.array(z.object({
    charge_code: z.number().int().positive(),
    charge_name: z.string().min(1),
    description: z.string().min(1),
    segment: z.string().min(1).max(50),
    category: z.string().min(1).max(50),
  })).min(1, 'At least one charge code is required'),
}); 