import { z } from 'zod';

export const CreateCountrySchema = z.object({
  country_code: z.string()
    .min(2, 'Country code must be at least 2 characters')
    .max(3, 'Country code must be at most 3 characters')
    .toUpperCase(),
  country_name: z.string()
    .min(2, 'Country name must be at least 2 characters')
    .max(100, 'Country name must be at most 100 characters'),
});

export const UpdateCountrySchema = z.object({
  id: z.string().uuid(),
  country_code: z.string()
    .min(2, 'Country code must be at least 2 characters')
    .max(3, 'Country code must be at most 3 characters')
    .toUpperCase()
    .optional(),
  country_name: z.string()
    .min(2, 'Country name must be at least 2 characters')
    .max(100, 'Country name must be at most 100 characters')
    .optional(),
});

export const DeleteCountrySchema = z.object({
  id: z.string().uuid(),
});

export const ImportCountriesSchema = z.object({
  countries: z.array(z.object({
    country_code: z.string()
      .min(2)
      .max(3)
      .toUpperCase(),
    country_name: z.string()
      .min(2)
      .max(100),
  })),
});

export type CreateCountryInput = z.infer<typeof CreateCountrySchema>;
export type UpdateCountryInput = z.infer<typeof UpdateCountrySchema>;
export type DeleteCountryInput = z.infer<typeof DeleteCountrySchema>;
export type ImportCountriesInput = z.infer<typeof ImportCountriesSchema>;
