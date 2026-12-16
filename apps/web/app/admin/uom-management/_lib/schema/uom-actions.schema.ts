import { z } from 'zod';

// UOM Types enum for validation
export const UOMTypeEnum = z.enum([
  'CONTAINER',
  'VOLUME',
  'WEIGHT',
  'DIMENSION',
  'PIECE',
  'TIME',
  'PERCENTAGE',
  'SHIPMENT'
]);

// Container Size Schemas
export const CreateContainerSizeSchema = z.object({
  size_code: z.string().min(1, 'Size code is required').max(10, 'Size code must be 10 characters or less'),
  description: z.string().min(1, 'Description is required').max(100, 'Description must be 100 characters or less'),
  length_feet: z.number().min(1, 'Length must be positive').optional(),
  width_feet: z.number().min(1, 'Width must be positive').optional(),
  height_feet: z.number().min(1, 'Height must be positive').optional(),
  teu_factor: z.number().min(0.1, 'TEU factor must be positive').max(10, 'TEU factor seems too large').optional(),
});

export const UpdateContainerSizeSchema = z.object({
  id: z.string().uuid(),
  size_code: z.string().min(1, 'Size code is required').max(10, 'Size code must be 10 characters or less'),
  description: z.string().min(1, 'Description is required').max(100, 'Description must be 100 characters or less'),
  length_feet: z.number().min(1, 'Length must be positive').optional(),
  width_feet: z.number().min(1, 'Width must be positive').optional(),
  height_feet: z.number().min(1, 'Height must be positive').optional(),
  teu_factor: z.number().min(0.1, 'TEU factor must be positive').max(10, 'TEU factor seems too large').optional(),
  is_active: z.boolean().optional(),
});

export const DeleteContainerSizeSchema = z.object({
  id: z.string().uuid(),
});

export const BulkImportContainerSizesSchema = z.object({
  containerSizes: z.array(CreateContainerSizeSchema),
});

// Units of Measurement Schemas
export const CreateUOMSchema = z.object({
  uom_code: z.string().min(1, 'UOM code is required').max(10, 'UOM code must be 10 characters or less'),
  uom_name: z.string().min(1, 'UOM name is required').max(50, 'UOM name must be 50 characters or less'),
  description: z.string().optional(),
  uom_type: UOMTypeEnum,
  base_unit: z.string().max(10, 'Base unit must be 10 characters or less').optional(),
  conversion_factor: z.number().min(0.000001, 'Conversion factor must be positive').max(1000000, 'Conversion factor seems too large').optional(),
});

export const UpdateUOMSchema = z.object({
  id: z.string().uuid(),
  uom_code: z.string().min(1, 'UOM code is required').max(10, 'UOM code must be 10 characters or less'),
  uom_name: z.string().min(1, 'UOM name is required').max(50, 'UOM name must be 50 characters or less'),
  description: z.string().optional(),
  uom_type: UOMTypeEnum,
  base_unit: z.string().max(10, 'Base unit must be 10 characters or less').optional(),
  conversion_factor: z.number().min(0.000001, 'Conversion factor must be positive').max(1000000, 'Conversion factor seems too large').optional(),
  is_active: z.boolean().optional(),
});

export const DeleteUOMSchema = z.object({
  id: z.string().uuid(),
});

export const BulkImportUOMSchema = z.object({
  unitsOfMeasurement: z.array(CreateUOMSchema),
});

// Type exports
export type CreateContainerSizeData = z.infer<typeof CreateContainerSizeSchema>;
export type UpdateContainerSizeData = z.infer<typeof UpdateContainerSizeSchema>;
export type DeleteContainerSizeData = z.infer<typeof DeleteContainerSizeSchema>;
export type BulkImportContainerSizesData = z.infer<typeof BulkImportContainerSizesSchema>;

export type CreateUOMData = z.infer<typeof CreateUOMSchema>;
export type UpdateUOMData = z.infer<typeof UpdateUOMSchema>;
export type DeleteUOMData = z.infer<typeof DeleteUOMSchema>;
export type BulkImportUOMData = z.infer<typeof BulkImportUOMSchema>;