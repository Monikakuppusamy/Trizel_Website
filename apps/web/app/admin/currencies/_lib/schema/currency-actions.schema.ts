import { z } from 'zod';

export const CreateCurrencySchema = z.object({
  currency_code: z
    .string()
    .min(3, 'Currency code must be 3 characters')
    .max(3, 'Currency code must be 3 characters')
    .regex(/^[A-Z]{3}$/, 'Must be 3 uppercase letters (ISO 4217)')
    .transform((v) => v.toUpperCase()),
  description: z
    .string()
    .min(2, 'Description must be at least 2 characters')
    .max(100, 'Description must be at most 100 characters'),
});

export const DeleteCurrencySchema = z.object({
  id: z.string().uuid(),
});

export type CreateCurrencyInput = z.infer<typeof CreateCurrencySchema>;
export type DeleteCurrencyInput = z.infer<typeof DeleteCurrencySchema>;
