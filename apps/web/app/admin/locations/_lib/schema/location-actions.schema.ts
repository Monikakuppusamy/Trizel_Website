import { z } from 'zod';

// Schema for creating a location
export const CreateLocationSchema = z.object({
  location_code: z.string()
    .min(5, 'Location code must be at least 5 characters')
    .max(10, 'Location code must not exceed 10 characters')
    .toUpperCase()
    .regex(/^[A-Z0-9]+$/, 'Location code must contain only uppercase letters and numbers'),
  description: z.string()
    .min(3, 'Description must be at least 3 characters')
    .max(255, 'Description must not exceed 255 characters'),
  location_type: z.enum(['PORT', 'AIRPORT', 'RAIL', 'CITY', 'BORDER', 'DEPOT', 'WAREHOUSE', 'FACTORY']),
  city_name: z.string()
    .min(2, 'City name must be at least 2 characters')
    .max(100, 'City name must not exceed 100 characters'),
  state_province: z.string().max(100, 'State/Province must not exceed 100 characters').optional(),
  country_id: z.string().uuid('Please select a valid country'),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  is_active: z.boolean().default(true),
});

// Schema for updating a location
export const UpdateLocationSchema = CreateLocationSchema.partial().extend({
  id: z.string().uuid(),
});

// Schema for deleting a location
export const DeleteLocationSchema = z.object({
  id: z.string().uuid(),
});

// Schema for importing locations
export const ImportLocationsSchema = z.object({
  locations: z.array(
    z.object({
      location_code: z.string(),
      description: z.string(),
      location_type: z.string(),
      city_name: z.string(),
      state_province: z.string().optional(),
      country_code: z.string(),
      latitude: z.string().optional(),
      longitude: z.string().optional(),
      is_active: z.string().optional(),
    })
  ),
});

// Type exports
export type CreateLocationInput = z.infer<typeof CreateLocationSchema>;
export type UpdateLocationInput = z.infer<typeof UpdateLocationSchema>;
export type DeleteLocationInput = z.infer<typeof DeleteLocationSchema>;
export type ImportLocationsInput = z.infer<typeof ImportLocationsSchema>;