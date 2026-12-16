import { z } from 'zod';

export const CreateAccountTaxRateSchema = z.object({
  tax_type_id: z.string().uuid('Invalid tax type'),
  rate: z.number().min(0).max(100, 'Rate must be between 0 and 100'),
  effective_from: z.string().min(1, 'Effective from date is required'),
  effective_to: z.string().nullable().optional(),
});

export const UpdateAccountTaxRateSchema = z.object({
  id: z.string().uuid(),
  rate: z.number().min(0).max(100, 'Rate must be between 0 and 100'),
  effective_from: z.string().min(1, 'Effective from date is required'),
  effective_to: z.string().nullable().optional(),
});

export const DeleteAccountTaxRateSchema = z.object({
  id: z.string().uuid(),
});

export type CreateAccountTaxRateInput = z.infer<typeof CreateAccountTaxRateSchema>;
export type UpdateAccountTaxRateInput = z.infer<typeof UpdateAccountTaxRateSchema>;
export type DeleteAccountTaxRateInput = z.infer<typeof DeleteAccountTaxRateSchema>;
