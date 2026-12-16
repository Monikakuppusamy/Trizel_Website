import { z } from 'zod';

// Tax Jurisdiction schemas
export const CreateJurisdictionSchema = z.object({
  code: z
    .string()
    .min(2, 'Code must be at least 2 characters')
    .max(10, 'Code must be at most 10 characters')
    .transform((val) => val.toUpperCase()),
  name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
});

export const UpdateJurisdictionSchema = z.object({
  id: z.string().uuid(),
  code: z
    .string()
    .min(2, 'Code must be at least 2 characters')
    .max(10, 'Code must be at most 10 characters')
    .transform((val) => val.toUpperCase()),
  name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
});

export const ToggleJurisdictionSchema = z.object({
  id: z.string().uuid(),
  is_active: z.boolean(),
});

export const DeleteJurisdictionSchema = z.object({
  id: z.string().uuid(),
});

// Tax Type schemas
export const CreateTaxTypeSchema = z.object({
  jurisdiction_id: z.string().uuid('Please select a jurisdiction'),
  code: z
    .string()
    .min(2, 'Code must be at least 2 characters')
    .max(20, 'Code must be at most 20 characters')
    .transform((val) => val.toUpperCase()),
  name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
  description: z.string().optional(),
  default_rate: z
    .number()
    .min(0, 'Rate must be at least 0')
    .max(100, 'Rate must be at most 100'),
});

export const UpdateTaxTypeSchema = z.object({
  id: z.string().uuid(),
  jurisdiction_id: z.string().uuid('Please select a jurisdiction'),
  code: z
    .string()
    .min(2, 'Code must be at least 2 characters')
    .max(20, 'Code must be at most 20 characters')
    .transform((val) => val.toUpperCase()),
  name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
  description: z.string().optional(),
  default_rate: z
    .number()
    .min(0, 'Rate must be at least 0')
    .max(100, 'Rate must be at most 100'),
});

export const ToggleTaxTypeSchema = z.object({
  id: z.string().uuid(),
  is_active: z.boolean(),
});

export const DeleteTaxTypeSchema = z.object({
  id: z.string().uuid(),
});

// Type exports
export type CreateJurisdictionInput = z.infer<typeof CreateJurisdictionSchema>;
export type UpdateJurisdictionInput = z.infer<typeof UpdateJurisdictionSchema>;
export type ToggleJurisdictionInput = z.infer<typeof ToggleJurisdictionSchema>;
export type CreateTaxTypeInput = z.infer<typeof CreateTaxTypeSchema>;
export type UpdateTaxTypeInput = z.infer<typeof UpdateTaxTypeSchema>;
export type ToggleTaxTypeInput = z.infer<typeof ToggleTaxTypeSchema>;
