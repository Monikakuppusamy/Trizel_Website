import { z } from 'zod';

export const CreateAccountExchangeRateSchema = z.object({
  from_currency: z.string().length(3, 'Currency code must be 3 characters'),
  to_currency: z.string().length(3, 'Currency code must be 3 characters'),
  rate: z.number().positive('Rate must be greater than 0'),
  effective_from: z.string().min(1, 'Effective from date is required'),
  effective_to: z.string().nullable().optional(),
});

export const UpdateAccountExchangeRateSchema = z.object({
  id: z.string().uuid(),
  rate: z.number().positive('Rate must be greater than 0'),
  effective_from: z.string().min(1, 'Effective from date is required'),
  effective_to: z.string().nullable().optional(),
});

export const DeleteAccountExchangeRateSchema = z.object({
  id: z.string().uuid(),
});

export type CreateAccountExchangeRateInput = z.infer<typeof CreateAccountExchangeRateSchema>;
export type UpdateAccountExchangeRateInput = z.infer<typeof UpdateAccountExchangeRateSchema>;
export type DeleteAccountExchangeRateInput = z.infer<typeof DeleteAccountExchangeRateSchema>;
