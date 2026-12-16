import { z } from 'zod';

// Schema for tax configuration on a charge
export const ChargeTaxSchema = z.object({
  tax_type_id: z.string().uuid(),
  override_rate: z.number().min(0).max(100).nullable().optional(),
});

// Schema for a single charge within a template
export const TemplateChargeSchema = z.object({
  id: z.string().uuid().optional(), // Optional for new charges
  charge_code_id: z.string().uuid().nullable(),
  uom: z.string().min(1),
  currency: z.string().length(3),
  amount: z.number().min(0),
  description: z.string().nullable().optional(),
  sort_order: z.number().int().min(0).default(0),
  // Tax configuration for this charge
  taxes: z.array(ChargeTaxSchema).optional(),
  // Phase 3: Base charge codes for % charges ("Apply % to")
  base_charge_code_ids: z.array(z.string().uuid()).optional().default([]),
});

// Schema for creating a location-based charge template
export const CreateChargeTemplateSchema = z.object({
  accountId: z.string().uuid(),
  name: z.string().min(1).max(255),

  // Location selectors (multi-select, Phase 1) — at least one across all dimensions required (validated in action)
  origin_location_codes: z.array(z.string()).max(50).optional(),
  pol_codes: z.array(z.string()).max(50).optional(),
  pod_codes: z.array(z.string()).max(50).optional(),
  destination_location_codes: z.array(z.string()).max(50).optional(),

  // Country code selectors (multi-select, Phase 1) — ISO alpha-3 (e.g., AUS, CHN, USA)
  origin_country_codes: z.array(z.string().max(3)).max(50).optional(),
  destination_country_codes: z.array(z.string().max(3)).max(50).optional(),

  // Legacy single-select fields — kept for backward compatibility
  origin_location_code: z.string().nullable().optional(),
  pol_code: z.string().nullable().optional(),
  pod_code: z.string().nullable().optional(),
  destination_location_code: z.string().nullable().optional(),
  origin_country_code: z.string().max(3).nullable().optional(),
  destination_country_code: z.string().max(3).nullable().optional(),

  // Transport modes - now supports multi-select (array)
  transport_modes: z.array(z.enum(['air', 'sea', 'road', 'rail', 'multimodal'])).min(1, 'At least one transport mode is required'),
  // Legacy single field for backward compatibility
  transport_mode: z.enum(['air', 'sea', 'road', 'rail', 'multimodal']).optional(),

  // Container types and sizes - now supports multi-select (arrays)
  container_type_ids: z.array(z.string().uuid()).optional(),
  container_size_ids: z.array(z.string().uuid()).optional(),
  // Legacy single fields for backward compatibility
  container_type_id: z.string().uuid().nullable().optional(),
  container_size_id: z.string().uuid().nullable().optional(),

  // Charges to add
  charges: z.array(TemplateChargeSchema).optional(),

  is_active: z.boolean().optional().default(true),
});

// Schema for updating a charge template
export const UpdateChargeTemplateSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  name: z.string().min(1).max(255).optional(),

  // Location selectors (multi-select, Phase 1)
  origin_location_codes: z.array(z.string()).max(50).optional(),
  pol_codes: z.array(z.string()).max(50).optional(),
  pod_codes: z.array(z.string()).max(50).optional(),
  destination_location_codes: z.array(z.string()).max(50).optional(),

  // Country code selectors (multi-select, Phase 1)
  origin_country_codes: z.array(z.string().max(3)).max(50).optional(),
  destination_country_codes: z.array(z.string().max(3)).max(50).optional(),

  // Legacy single-select fields
  origin_location_code: z.string().nullable().optional(),
  pol_code: z.string().nullable().optional(),
  pod_code: z.string().nullable().optional(),
  destination_location_code: z.string().nullable().optional(),
  origin_country_code: z.string().max(3).nullable().optional(),
  destination_country_code: z.string().max(3).nullable().optional(),

  // Transport modes - multi-select
  transport_modes: z.array(z.enum(['air', 'sea', 'road', 'rail', 'multimodal'])).optional(),
  // Legacy single field
  transport_mode: z.enum(['air', 'sea', 'road', 'rail', 'multimodal']).optional(),

  // Container types and sizes - multi-select
  container_type_ids: z.array(z.string().uuid()).optional(),
  container_size_ids: z.array(z.string().uuid()).optional(),
  // Legacy single fields
  container_type_id: z.string().uuid().nullable().optional(),
  container_size_id: z.string().uuid().nullable().optional(),

  is_active: z.boolean().optional(),
});

// Schema for deleting a charge template
export const DeleteChargeTemplateSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
});

// Schema for adding a charge to a template
export const AddTemplateChargeSchema = z.object({
  templateId: z.string().uuid(),
  accountId: z.string().uuid(),
  charge: TemplateChargeSchema,
});

// Schema for removing a charge from a template
export const RemoveTemplateChargeSchema = z.object({
  chargeId: z.string().uuid(),
  templateId: z.string().uuid(),
  accountId: z.string().uuid(),
});

// Schema for reordering charges in a template
export const ReorderTemplateChargesSchema = z.object({
  templateId: z.string().uuid(),
  accountId: z.string().uuid(),
  chargeOrders: z.array(z.object({
    id: z.string().uuid(),
    sort_order: z.number().int().min(0),
  })),
});

// Schema for updating a single charge
export const UpdateTemplateChargeSchema = z.object({
  chargeId: z.string().uuid(),
  templateId: z.string().uuid(),
  accountId: z.string().uuid(),
  updates: TemplateChargeSchema.partial(),
});

// Type exports
export type ChargeTax = z.infer<typeof ChargeTaxSchema>;
export type TemplateCharge = z.infer<typeof TemplateChargeSchema>;
export type CreateChargeTemplateInput = z.infer<typeof CreateChargeTemplateSchema>;
export type UpdateChargeTemplateInput = z.infer<typeof UpdateChargeTemplateSchema>;
export type AddTemplateChargeInput = z.infer<typeof AddTemplateChargeSchema>;
export type RemoveTemplateChargeInput = z.infer<typeof RemoveTemplateChargeSchema>;
export type ReorderTemplateChargesInput = z.infer<typeof ReorderTemplateChargesSchema>;
export type UpdateTemplateChargeInput = z.infer<typeof UpdateTemplateChargeSchema>;
