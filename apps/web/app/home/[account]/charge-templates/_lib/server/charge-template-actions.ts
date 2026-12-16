'use server';

import { z } from 'zod';
import { SupabaseClient } from '@supabase/supabase-js';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';
import { checkTemplateOverlap, type OverlapCheckResult } from './template-overlap.service';
import { validatePercentageCharges, type PercentageValidationError } from './template-percentage-validation.service';

import {
  CreateChargeTemplateSchema,
  UpdateChargeTemplateSchema,
  DeleteChargeTemplateSchema,
  AddTemplateChargeSchema,
  RemoveTemplateChargeSchema,
  ReorderTemplateChargesSchema,
  UpdateTemplateChargeSchema,
  TemplateCharge,
  ChargeTax,
} from './charge-template-schemas';

/**
 * Validate that at least one location is provided.
 * Accepts exact location codes and country codes as valid location specifiers.
 */
function validateAtLeastOneLocation(data: {
  origin_location_code?: string | null;
  pol_code?: string | null;
  pod_code?: string | null;
  destination_location_code?: string | null;
  origin_country_code?: string | null;
  destination_country_code?: string | null;
  // Phase 1 multi-select arrays
  origin_location_codes?: string[];
  pol_codes?: string[];
  pod_codes?: string[];
  destination_location_codes?: string[];
  origin_country_codes?: string[];
  destination_country_codes?: string[];
}): boolean {
  return !!(
    data.origin_location_code ||
    data.pol_code ||
    data.pod_code ||
    data.destination_location_code ||
    data.origin_country_code ||
    data.destination_country_code ||
    // Phase 1 multi-select arrays
    (data.origin_location_codes && data.origin_location_codes.length > 0) ||
    (data.pol_codes && data.pol_codes.length > 0) ||
    (data.pod_codes && data.pod_codes.length > 0) ||
    (data.destination_location_codes && data.destination_location_codes.length > 0) ||
    (data.origin_country_codes && data.origin_country_codes.length > 0) ||
    (data.destination_country_codes && data.destination_country_codes.length > 0)
  );
}

/**
 * Check if user has permission to manage rate cards for the account
 */
async function checkPermission(
  client: SupabaseClient<Database>,
  userId: string,
  accountId: string
): Promise<boolean> {
  const { data: hasPermission } = await client.rpc('has_permission', {
    user_id: userId,
    account_id: accountId,
    permission_name: 'rate_cards.manage' as Database['public']['Enums']['app_permissions'],
  });
  return !!hasPermission;
}

/**
 * Phase 2: Check for overlapping charges across templates before save.
 * Returns errors (block save) and warnings (allow with acknowledgment).
 */
export const checkTemplateOverlapAction = enhanceAction(
  async function (data) {
    // Phase 2: Overlap check
    const overlapResult = await checkTemplateOverlap({
      templateId: data.templateId,
      lspAccountId: data.accountId,
      originCodes: data.origin_location_codes ?? [],
      polCodes: data.pol_codes ?? [],
      podCodes: data.pod_codes ?? [],
      destinationCodes: data.destination_location_codes ?? [],
      originCountryCodes: data.origin_country_codes ?? [],
      destinationCountryCodes: data.destination_country_codes ?? [],
      containerTypeIds: data.container_type_ids ?? [],
      containerSizeIds: data.container_size_ids ?? [],
      charges: (data.charges ?? []).map((c: any) => ({
        charge_code_id: c.charge_code_id,
        currency: c.currency,
        uom: c.uom,
      })),
    });

    // Phase 3: Percentage charge validation
    const percentResult = await validatePercentageCharges(
      (data.charges ?? []).map((c: any) => ({
        charge_code_id: c.charge_code_id,
        uom: c.uom,
        currency: c.currency,
        base_charge_code_ids: c.base_charge_code_ids ?? [],
      })),
    );

    // Merge % errors into overlap conflicts as errors
    if (!percentResult.valid) {
      for (const err of percentResult.errors) {
        overlapResult.conflicts.push({
          type: 'error',
          rule: 'duplicate_charge',
          message: err.message,
          conflictingTemplateId: '',
          conflictingTemplateName: err.errorType === 'circular_dependency' ? 'Circular Dependency' : 'Percentage Validation',
          chargeCodeId: '',
          chargeCodeName: '',
          currency: '',
          uom: '%',
        });
        overlapResult.hasErrors = true;
      }
    }

    return overlapResult;
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid().optional(),
      accountId: z.string().uuid(),
      origin_location_codes: z.array(z.string()).optional(),
      pol_codes: z.array(z.string()).optional(),
      pod_codes: z.array(z.string()).optional(),
      destination_location_codes: z.array(z.string()).optional(),
      origin_country_codes: z.array(z.string()).optional(),
      destination_country_codes: z.array(z.string()).optional(),
      container_type_ids: z.array(z.string().uuid()).optional(),
      container_size_ids: z.array(z.string().uuid()).optional(),
      charges: z.array(z.object({
        charge_code_id: z.string().uuid().nullable().optional(),
        currency: z.string(),
        uom: z.string(),
        base_charge_code_ids: z.array(z.string().uuid()).optional(),
      })),
    }),
  },
);

/**
 * Create a new location-based charge template with multi-select support
 */
export const createChargeTemplateAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const {
      accountId,
      charges,
      transport_modes,
      container_type_ids,
      container_size_ids,
      origin_country_code,
      destination_country_code,
      // Phase 1 multi-select location arrays
      origin_location_codes,
      pol_codes,
      pod_codes,
      destination_location_codes,
      origin_country_codes,
      destination_country_codes,
      ...templateData
    } = data;

    // Validate at least one location (including country codes)
    if (!validateAtLeastOneLocation({
      ...templateData,
      origin_country_code,
      destination_country_code,
      origin_location_codes,
      pol_codes,
      pod_codes,
      destination_location_codes,
      origin_country_codes,
      destination_country_codes,
    })) {
      throw new Error('At least one location (Origin, POL, POD, Destination, or Country) must be specified');
    }

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to create charge templates');
    }

    // Use first transport mode for legacy field (for backward compatibility)
    const primaryTransportMode = transport_modes?.[0] || templateData.transport_mode || 'sea';

    // Insert the template (populate legacy single columns from arrays if provided)
    const { data: template, error: templateError } = await client
      .from('charge_templates')
      .insert({
        name: templateData.name,
        origin_location_code: origin_location_codes?.[0] || templateData.origin_location_code || null,
        pol_code: pol_codes?.[0] || templateData.pol_code || null,
        pod_code: pod_codes?.[0] || templateData.pod_code || null,
        destination_location_code: destination_location_codes?.[0] || templateData.destination_location_code || null,
        origin_country_code: origin_country_codes?.[0] || origin_country_code || null,
        destination_country_code: destination_country_codes?.[0] || destination_country_code || null,
        transport_mode: primaryTransportMode,
        container_type_id: container_type_ids?.[0] || templateData.container_type_id || null,
        container_size_id: container_size_ids?.[0] || templateData.container_size_id || null,
        is_active: templateData.is_active ?? true,
        lsp_account_id: accountId,
        created_by: user.id,
        updated_by: user.id,
      })
      .select()
      .single();

    if (templateError) {
      console.error('Error creating charge template:', templateError);

      if (templateError.code === '23505') {
        throw new Error('A template with this location combination already exists');
      }

      throw new Error('Failed to create charge template');
    }

    // Insert transport modes into junction table
    if (transport_modes && transport_modes.length > 0) {
      const transportModeInserts = transport_modes.map((mode) => ({
        template_id: template.id,
        transport_mode: mode,
      }));

      const { error: transportError } = await client
        .from('charge_template_transport_modes')
        .insert(transportModeInserts);

      if (transportError) {
        console.error('Error creating transport mode junctions:', transportError);
        await client.from('charge_templates').delete().eq('id', template.id);
        throw new Error('Failed to create transport mode associations');
      }
    }

    // Insert container types into junction table
    if (container_type_ids && container_type_ids.length > 0) {
      const containerTypeInserts = container_type_ids.map((typeId) => ({
        template_id: template.id,
        container_type_id: typeId,
      }));

      const { error: containerTypeError } = await client
        .from('charge_template_container_types')
        .insert(containerTypeInserts);

      if (containerTypeError) {
        console.error('Error creating container type junctions:', containerTypeError);
        await client.from('charge_templates').delete().eq('id', template.id);
        throw new Error('Failed to create container type associations');
      }
    }

    // Insert container sizes into junction table
    if (container_size_ids && container_size_ids.length > 0) {
      const containerSizeInserts = container_size_ids.map((sizeId) => ({
        template_id: template.id,
        container_size_id: sizeId,
      }));

      const { error: containerSizeError } = await client
        .from('charge_template_container_sizes')
        .insert(containerSizeInserts);

      if (containerSizeError) {
        console.error('Error creating container size junctions:', containerSizeError);
        await client.from('charge_templates').delete().eq('id', template.id);
        throw new Error('Failed to create container size associations');
      }
    }

    // Insert Phase 1 multi-select location junction tables
    const locationJunctions = [
      { table: 'charge_template_origins' as const, values: origin_location_codes, key: 'location_code' as const },
      { table: 'charge_template_pols' as const, values: pol_codes, key: 'port_code' as const },
      { table: 'charge_template_pods' as const, values: pod_codes, key: 'port_code' as const },
      { table: 'charge_template_destinations' as const, values: destination_location_codes, key: 'location_code' as const },
      { table: 'charge_template_origin_countries' as const, values: origin_country_codes, key: 'country_code' as const },
      { table: 'charge_template_destination_countries' as const, values: destination_country_codes, key: 'country_code' as const },
    ];

    for (const { table, values, key } of locationJunctions) {
      if (values && values.length > 0) {
        const inserts = values.map((val) => ({
          template_id: template.id,
          [key]: val,
        }));

        const { error: junctionError } = await client
          .from(table)
          .insert(inserts as any);

        if (junctionError) {
          console.error(`Error creating ${table} junctions:`, junctionError);
          await client.from('charge_templates').delete().eq('id', template.id);
          throw new Error(`Failed to create ${table} associations`);
        }
      }
    }

    // If charges are provided, insert them with tax associations
    if (charges && charges.length > 0) {
      for (let index = 0; index < charges.length; index++) {
        const charge = charges[index];
        if (!charge) continue;

        const { data: insertedCharge, error: chargeError } = await client
          .from('charge_template_charges')
          .insert({
            template_id: template.id,
            charge_code_id: charge.charge_code_id || null,
            uom: charge.uom,
            currency: charge.currency,
            amount: charge.amount,
            description: charge.description || null,
            sort_order: charge.sort_order ?? index,
            base_charge_code_ids: charge.base_charge_code_ids ?? [],
          })
          .select()
          .single();

        if (chargeError) {
          console.error('Error creating template charge:', chargeError);
          await client.from('charge_templates').delete().eq('id', template.id);
          throw new Error('Failed to create template charges');
        }

        // Insert tax associations for this charge
        if (charge.taxes && charge.taxes.length > 0 && insertedCharge) {
          const taxInserts = charge.taxes.map((tax) => ({
            charge_id: insertedCharge.id,
            tax_type_id: tax.tax_type_id,
            override_rate: tax.override_rate ?? null,
          }));

          const { error: taxError } = await client
            .from('charge_template_charge_taxes')
            .insert(taxInserts);

          if (taxError) {
            console.error('Error creating charge tax associations:', taxError);
            await client.from('charge_templates').delete().eq('id', template.id);
            throw new Error('Failed to create charge tax associations');
          }
        }
      }
    }

    // Fetch the complete template with all associations
    const { data: completeTemplate, error: fetchError } = await client
      .from('charge_templates')
      .select(`
        *,
        charges:charge_template_charges(
          *,
          taxes:charge_template_charge_taxes(*)
        ),
        transport_modes:charge_template_transport_modes(transport_mode),
        container_types:charge_template_container_types(container_type_id),
        container_sizes:charge_template_container_sizes(container_size_id)
      `)
      .eq('id', template.id)
      .single();

    if (fetchError) {
      console.error('Error fetching complete template:', fetchError);
    }

    return { success: true, data: completeTemplate || template };
  },
  {
    auth: true,
    schema: CreateChargeTemplateSchema,
  }
);

/**
 * Update an existing charge template with multi-select support
 */
export const updateChargeTemplateAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const {
      id, accountId, transport_modes, container_type_ids, container_size_ids,
      // Phase 1 multi-select location arrays
      origin_location_codes, pol_codes, pod_codes, destination_location_codes,
      origin_country_codes, destination_country_codes,
      ...updates
    } = data;

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to update charge templates');
    }

    // If updating locations or country codes, validate at least one is provided
    const locationFields = [
      'origin_location_code', 'pol_code', 'pod_code', 'destination_location_code',
      'origin_country_code', 'destination_country_code',
    ];
    const hasLocationUpdate = locationFields.some(field => field in updates);

    if (hasLocationUpdate) {
      // Get current template to merge with updates
      const { data: currentTemplate } = await client
        .from('charge_templates')
        .select('origin_location_code, pol_code, pod_code, destination_location_code, origin_country_code, destination_country_code')
        .eq('id', id)
        .single();

      const mergedLocations = {
        origin_location_code: updates.origin_location_code ?? currentTemplate?.origin_location_code,
        pol_code: updates.pol_code ?? currentTemplate?.pol_code,
        pod_code: updates.pod_code ?? currentTemplate?.pod_code,
        destination_location_code: updates.destination_location_code ?? currentTemplate?.destination_location_code,
        origin_country_code: updates.origin_country_code ?? currentTemplate?.origin_country_code,
        destination_country_code: updates.destination_country_code ?? currentTemplate?.destination_country_code,
      };

      if (!validateAtLeastOneLocation(mergedLocations)) {
        throw new Error('At least one location must be specified');
      }
    }

    // Build update object, using first transport mode for legacy field if provided
    const updateData: Record<string, unknown> = {
      ...updates,
      updated_by: user.id,
    };

    if (transport_modes && transport_modes.length > 0) {
      updateData.transport_mode = transport_modes[0];
    }
    if (container_type_ids && container_type_ids.length > 0) {
      updateData.container_type_id = container_type_ids[0];
    }
    if (container_size_ids && container_size_ids.length > 0) {
      updateData.container_size_id = container_size_ids[0];
    }

    const { data: template, error } = await client
      .from('charge_templates')
      .update(updateData)
      .eq('id', id)
      .eq('lsp_account_id', accountId)
      .select()
      .single();

    if (error) {
      console.error('Error updating charge template:', error);

      if (error.code === '23505') {
        throw new Error('A template with this location combination already exists');
      }

      throw new Error('Failed to update charge template');
    }

    // Update transport modes junction if provided
    if (transport_modes !== undefined) {
      // Delete existing associations
      await client
        .from('charge_template_transport_modes')
        .delete()
        .eq('template_id', id);

      // Insert new associations
      if (transport_modes.length > 0) {
        const transportModeInserts = transport_modes.map((mode) => ({
          template_id: id,
          transport_mode: mode,
        }));

        const { error: transportError } = await client
          .from('charge_template_transport_modes')
          .insert(transportModeInserts);

        if (transportError) {
          console.error('Error updating transport mode junctions:', transportError);
          throw new Error('Failed to update transport mode associations');
        }
      }
    }

    // Update container types junction if provided
    if (container_type_ids !== undefined) {
      // Delete existing associations
      await client
        .from('charge_template_container_types')
        .delete()
        .eq('template_id', id);

      // Insert new associations
      if (container_type_ids.length > 0) {
        const containerTypeInserts = container_type_ids.map((typeId) => ({
          template_id: id,
          container_type_id: typeId,
        }));

        const { error: containerTypeError } = await client
          .from('charge_template_container_types')
          .insert(containerTypeInserts);

        if (containerTypeError) {
          console.error('Error updating container type junctions:', containerTypeError);
          throw new Error('Failed to update container type associations');
        }
      }
    }

    // Update container sizes junction if provided
    if (container_size_ids !== undefined) {
      // Delete existing associations
      await client
        .from('charge_template_container_sizes')
        .delete()
        .eq('template_id', id);

      // Insert new associations
      if (container_size_ids.length > 0) {
        const containerSizeInserts = container_size_ids.map((sizeId) => ({
          template_id: id,
          container_size_id: sizeId,
        }));

        const { error: containerSizeError } = await client
          .from('charge_template_container_sizes')
          .insert(containerSizeInserts);

        if (containerSizeError) {
          console.error('Error updating container size junctions:', containerSizeError);
          throw new Error('Failed to update container size associations');
        }
      }
    }

    // Update Phase 1 multi-select location junction tables
    const locationJunctionUpdates = [
      { table: 'charge_template_origins' as const, values: origin_location_codes, key: 'location_code' as const },
      { table: 'charge_template_pols' as const, values: pol_codes, key: 'port_code' as const },
      { table: 'charge_template_pods' as const, values: pod_codes, key: 'port_code' as const },
      { table: 'charge_template_destinations' as const, values: destination_location_codes, key: 'location_code' as const },
      { table: 'charge_template_origin_countries' as const, values: origin_country_codes, key: 'country_code' as const },
      { table: 'charge_template_destination_countries' as const, values: destination_country_codes, key: 'country_code' as const },
    ];

    for (const { table, values, key } of locationJunctionUpdates) {
      if (values !== undefined) {
        // Delete existing and re-insert
        await client.from(table).delete().eq('template_id', id);

        if (values.length > 0) {
          const inserts = values.map((val) => ({
            template_id: id,
            [key]: val,
          }));

          const { error: junctionError } = await client
            .from(table)
            .insert(inserts as any);

          if (junctionError) {
            console.error(`Error updating ${table} junctions:`, junctionError);
            throw new Error(`Failed to update ${table} associations`);
          }
        }

        // Also update the legacy single column with first value for backward compatibility
        const legacyColumnMap: Record<string, string> = {
          charge_template_origins: 'origin_location_code',
          charge_template_pols: 'pol_code',
          charge_template_pods: 'pod_code',
          charge_template_destinations: 'destination_location_code',
          charge_template_origin_countries: 'origin_country_code',
          charge_template_destination_countries: 'destination_country_code',
        };

        const legacyColumn = legacyColumnMap[table];
        if (legacyColumn) {
          await client
            .from('charge_templates')
            .update({ [legacyColumn]: values[0] || null } as any)
            .eq('id', id);
        }
      }
    }

    // Fetch the updated template with all associations
    const { data: completeTemplate, error: fetchError } = await client
      .from('charge_templates')
      .select(`
        *,
        charges:charge_template_charges(
          *,
          taxes:charge_template_charge_taxes(*)
        ),
        transport_modes:charge_template_transport_modes(transport_mode),
        container_types:charge_template_container_types(container_type_id),
        container_sizes:charge_template_container_sizes(container_size_id),
        origins:charge_template_origins(location_code),
        pols:charge_template_pols(port_code),
        pods:charge_template_pods(port_code),
        destinations:charge_template_destinations(location_code),
        origin_countries:charge_template_origin_countries(country_code),
        destination_countries:charge_template_destination_countries(country_code)
      `)
      .eq('id', id)
      .single();

    if (fetchError) {
      console.error('Error fetching updated template:', fetchError);
    }

    return { success: true, data: completeTemplate || template };
  },
  {
    auth: true,
    schema: UpdateChargeTemplateSchema,
  }
);

/**
 * Delete a charge template
 */
export const deleteChargeTemplateAction = enhanceAction(
  async function ({ id, accountId }, user) {
    const client = getSupabaseServerClient();

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to delete charge templates');
    }

    // Check if template is in use
    const { count } = await client
      .from('rate_card_charges')
      .select('*', { count: 'exact', head: true })
      .or(`charge_template_id.eq.${id},original_template_id.eq.${id}`);

    if (count && count > 0) {
      throw new Error(
        `Cannot delete template that is in use by ${count} charge(s). Please unlink all charges first.`
      );
    }

    // Delete the template (charges will cascade delete)
    const { error } = await client
      .from('charge_templates')
      .delete()
      .eq('id', id)
      .eq('lsp_account_id', accountId);

    if (error) {
      console.error('Error deleting charge template:', error);
      throw new Error('Failed to delete charge template');
    }

    return { success: true };
  },
  {
    auth: true,
    schema: DeleteChargeTemplateSchema,
  }
);

/**
 * Add a charge to a template
 */
export const addTemplateChargeAction = enhanceAction(
  async function ({ templateId, accountId, charge }, user) {
    const client = getSupabaseServerClient();

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to manage charge templates');
    }

    // Verify template belongs to the account
    const { data: template } = await client
      .from('charge_templates')
      .select('id')
      .eq('id', templateId)
      .eq('lsp_account_id', accountId)
      .single();

    if (!template) {
      throw new Error('Template not found');
    }

    // Get the next sort order if not provided
    let sortOrder = charge.sort_order;
    if (sortOrder === undefined || sortOrder === 0) {
      const { data: maxOrder } = await client
        .from('charge_template_charges')
        .select('sort_order')
        .eq('template_id', templateId)
        .order('sort_order', { ascending: false })
        .limit(1)
        .single();

      sortOrder = (maxOrder?.sort_order ?? -1) + 1;
    }

    const { data: newCharge, error } = await client
      .from('charge_template_charges')
      .insert({
        template_id: templateId,
        charge_code_id: charge.charge_code_id || null,
        uom: charge.uom,
        currency: charge.currency,
        amount: charge.amount,
        description: charge.description || null,
        sort_order: sortOrder,
      })
      .select()
      .single();

    if (error) {
      console.error('Error adding template charge:', error);
      throw new Error('Failed to add charge to template');
    }

    return { success: true, data: newCharge };
  },
  {
    auth: true,
    schema: AddTemplateChargeSchema,
  }
);

/**
 * Remove a charge from a template
 */
export const removeTemplateChargeAction = enhanceAction(
  async function ({ chargeId, templateId, accountId }, user) {
    const client = getSupabaseServerClient();

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to manage charge templates');
    }

    // Verify template belongs to the account
    const { data: template } = await client
      .from('charge_templates')
      .select('id')
      .eq('id', templateId)
      .eq('lsp_account_id', accountId)
      .single();

    if (!template) {
      throw new Error('Template not found');
    }

    const { error } = await client
      .from('charge_template_charges')
      .delete()
      .eq('id', chargeId)
      .eq('template_id', templateId);

    if (error) {
      console.error('Error removing template charge:', error);
      throw new Error('Failed to remove charge from template');
    }

    return { success: true };
  },
  {
    auth: true,
    schema: RemoveTemplateChargeSchema,
  }
);

/**
 * Reorder charges in a template
 */
export const reorderTemplateChargesAction = enhanceAction(
  async function ({ templateId, accountId, chargeOrders }, user) {
    const client = getSupabaseServerClient();

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to manage charge templates');
    }

    // Verify template belongs to the account
    const { data: template } = await client
      .from('charge_templates')
      .select('id')
      .eq('id', templateId)
      .eq('lsp_account_id', accountId)
      .single();

    if (!template) {
      throw new Error('Template not found');
    }

    // Update each charge's sort order
    const updatePromises = chargeOrders.map(({ id, sort_order }) =>
      client
        .from('charge_template_charges')
        .update({ sort_order })
        .eq('id', id)
        .eq('template_id', templateId)
    );

    const results = await Promise.all(updatePromises);
    const hasError = results.some(result => result.error);

    if (hasError) {
      console.error('Error reordering template charges');
      throw new Error('Failed to reorder charges');
    }

    return { success: true };
  },
  {
    auth: true,
    schema: ReorderTemplateChargesSchema,
  }
);

/**
 * Update a single charge in a template
 */
export const updateTemplateChargeAction = enhanceAction(
  async function ({ chargeId, templateId, accountId, updates }, user) {
    const client = getSupabaseServerClient();

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to manage charge templates');
    }

    // Verify template belongs to the account
    const { data: template } = await client
      .from('charge_templates')
      .select('id')
      .eq('id', templateId)
      .eq('lsp_account_id', accountId)
      .single();

    if (!template) {
      throw new Error('Template not found');
    }

    const { data: updatedCharge, error } = await client
      .from('charge_template_charges')
      .update(updates)
      .eq('id', chargeId)
      .eq('template_id', templateId)
      .select()
      .single();

    if (error) {
      console.error('Error updating template charge:', error);
      throw new Error('Failed to update charge');
    }

    return { success: true, data: updatedCharge };
  },
  {
    auth: true,
    schema: UpdateTemplateChargeSchema,
  }
);

/**
 * Get a template with all its charges and junction table associations
 */
export const getChargeTemplateWithChargesAction = enhanceAction(
  async function ({ templateId, accountId }, user) {
    const client = getSupabaseServerClient();

    const { data: template, error } = await client
      .from('charge_templates')
      .select(`
        *,
        charges:charge_template_charges(
          *,
          charge_code:charge_codes(*),
          taxes:charge_template_charge_taxes(
            *,
            tax_type:tax_types(*)
          )
        ),
        transport_modes:charge_template_transport_modes(transport_mode),
        container_types:charge_template_container_types(
          container_type_id,
          container_type:container_types(*)
        ),
        container_sizes:charge_template_container_sizes(
          container_size_id,
          container_size:container_sizes(*)
        )
      `)
      .eq('id', templateId)
      .eq('lsp_account_id', accountId)
      .single();

    if (error) {
      console.error('Error fetching template:', error);
      throw new Error('Template not found');
    }

    return { success: true, data: template };
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid(),
      accountId: z.string().uuid(),
    }),
  }
);

/**
 * Find a matching charge template based on location parameters
 * Used for dynamic template matching when editing lane pair locations
 */
export const findMatchingTemplateAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const { accountId, origin, pol, pod, destination, transportMode, containerTypeId, containerSizeId } = data;

    // At least one location must be provided
    if (!origin && !pol && !pod && !destination) {
      return { success: true, data: null };
    }

    // Call the database matching function
    const { data: matchResult, error: matchError } = await client
      .rpc('get_matching_charge_template', {
        p_lsp_account_id: accountId,
        p_origin: origin ?? undefined,
        p_pol: pol ?? undefined,
        p_pod: pod ?? undefined,
        p_destination: destination ?? undefined,
        p_transport_mode: transportMode ?? undefined,
        p_container_type_id: containerTypeId ?? undefined,
        p_container_size_id: containerSizeId ?? undefined,
      });

    if (matchError) {
      console.error('Error matching template:', matchError);
      throw new Error('Failed to find matching template');
    }

    // No match found
    if (!matchResult || matchResult.length === 0) {
      return { success: true, data: null };
    }

    const match = matchResult[0] as {
      template_id: string;
      template_name: string;
      match_score: number;
      origin_match: boolean;
      pol_match: boolean;
      pod_match: boolean;
      destination_match: boolean;
      container_type_match: boolean;
      container_size_match: boolean;
      transport_mode_match: boolean;
      origin_country_match: boolean;
      destination_country_match: boolean;
    };

    if (!match) {
      return { success: true, data: null };
    }

    // Fetch the complete template with charges
    const { data: template, error: templateError } = await client
      .from('charge_templates')
      .select(`
        *,
        charges:charge_template_charges(
          *,
          charge_code:charge_codes(id, charge_code, charge_name, segment)
        )
      `)
      .eq('id', match.template_id)
      .single();

    if (templateError || !template) {
      console.error('Error fetching matched template:', templateError);
      throw new Error('Failed to fetch matched template details');
    }

    // Sort charges by sort_order
    const sortedCharges = [...(template.charges || [])].sort(
      (a, b) => a.sort_order - b.sort_order
    );

    return {
      success: true,
      data: {
        template: {
          ...template,
          charges: sortedCharges,
        },
        matchDetails: {
          templateId: match.template_id,
          templateName: match.template_name,
          matchScore: match.match_score,
          originMatch: match.origin_match,
          polMatch: match.pol_match,
          podMatch: match.pod_match,
          destinationMatch: match.destination_match,
          containerTypeMatch: match.container_type_match,
          containerSizeMatch: match.container_size_match,
          transportModeMatch: match.transport_mode_match,
          originCountryMatch: match.origin_country_match,
          destinationCountryMatch: match.destination_country_match,
        },
      },
    };
  },
  {
    auth: true,
    schema: z.object({
      accountId: z.string().uuid(),
      origin: z.string().nullable().optional(),
      pol: z.string().nullable().optional(),
      pod: z.string().nullable().optional(),
      destination: z.string().nullable().optional(),
      transportMode: z.enum(['sea', 'air', 'road', 'rail', 'multimodal']).nullable().optional(),
      containerTypeId: z.string().uuid().nullable().optional(),
      containerSizeId: z.string().uuid().nullable().optional(),
    }),
  }
);

/**
 * Check for parent templates and compare charges (inheritance validation)
 */
export const checkTemplateInheritanceAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const {
      accountId,
      templateId,
      origin_location_code,
      pol_code,
      pod_code,
      destination_location_code,
      origin_country_code,
      destination_country_code,
      charges
    } = data;

    // Import the inheritance service
    const { createTemplateInheritanceService } = await import('./template-inheritance.service');
    const service = createTemplateInheritanceService(client);

    // Build template data for comparison, coercing undefined to null for TemplateData compatibility
    const templateData = {
      id: templateId,
      lspAccountId: accountId,
      name: '', // Not needed for inheritance check
      origin_location_code: origin_location_code ?? null,
      pol_code: pol_code ?? null,
      pod_code: pod_code ?? null,
      destination_location_code: destination_location_code ?? null,
      origin_country_code: origin_country_code ?? null,
      destination_country_code: destination_country_code ?? null,
      transport_modes: [] as string[],
      container_type_ids: [] as string[],
      container_size_ids: [] as string[],
      charges: charges.map((c: { charge_code_id?: string | null; uom: string; currency: string; amount: number; description?: string | null }) => ({
        charge_code_id: c.charge_code_id ?? null,
        uom: c.uom,
        currency: c.currency,
        amount: c.amount,
        description: c.description ?? null,
      })),
    };

    // Find parent templates
    const parentTemplates = await service.findParentTemplates(templateData);

    if (parentTemplates.length === 0) {
      return { success: true, data: { hasParent: false } };
    }

    // Get the most specific parent (first in the sorted list)
    const parent = parentTemplates[0];

    if (!parent) {
      return { success: true, data: { hasParent: false } };
    }

    // Compare charges with parent
    const comparisons = await service.compareWithParent(templateData, parent.id);

    const hasDeviations = comparisons.some(c => c.status !== 'unchanged');

    return {
      success: true,
      data: {
        hasParent: true,
        parentTemplate: parent,
        comparisons,
        hasDeviations,
      },
    };
  },
  {
    auth: true,
    schema: z.object({
      accountId: z.string().uuid(),
      templateId: z.string().uuid().optional(),
      origin_location_code: z.string().nullable().optional(),
      pol_code: z.string().nullable().optional(),
      pod_code: z.string().nullable().optional(),
      destination_location_code: z.string().nullable().optional(),
      origin_country_code: z.string().max(3).nullable().optional(),
      destination_country_code: z.string().max(3).nullable().optional(),
      charges: z.array(z.object({
        charge_code_id: z.string().uuid().nullable().optional(),
        uom: z.string(),
        currency: z.string(),
        amount: z.number(),
        description: z.string().nullable().optional(),
      })),
    }),
  }
);

/**
 * Save deviation acknowledgment when user proceeds with template that deviates from parent
 */
export const saveTemplateDeviationAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const { accountId, templateId, parentTemplateId, deviations, reason } = data;

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to manage charge templates');
    }

    // Import the inheritance service
    const { createTemplateInheritanceService } = await import('./template-inheritance.service');
    const service = createTemplateInheritanceService(client);

    // Save deviations
    await service.saveDeviation(templateId, parentTemplateId, deviations as any, reason, user.id);

    return { success: true };
  },
  {
    auth: true,
    schema: z.object({
      accountId: z.string().uuid(),
      templateId: z.string().uuid(),
      parentTemplateId: z.string().uuid(),
      deviations: z.array(z.object({
        charge_code_id: z.string().uuid().nullable(),
        status: z.enum(['missing', 'modified', 'added', 'unchanged']),
        parent_amount: z.number().nullable(),
        parent_currency: z.string().nullable(),
        template_amount: z.number().nullable(),
        template_currency: z.string().nullable(),
      })),
      reason: z.string().min(1, 'Acknowledgment reason is required'),
    }),
  }
);

/**
 * Get deviations for a template
 */
export const getTemplateDeviationsAction = enhanceAction(
  async function ({ templateId, accountId }, user) {
    const client = getSupabaseServerClient();

    // Import the inheritance service
    const { createTemplateInheritanceService } = await import('./template-inheritance.service');
    const service = createTemplateInheritanceService(client);

    const deviations = await service.getDeviations(templateId);

    return { success: true, data: deviations };
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid(),
      accountId: z.string().uuid(),
    }),
  }
);

/**
 * Create a new version of a template before update
 */
export const createTemplateVersionAction = enhanceAction(
  async function ({ templateId, accountId, changeSummary }, user) {
    const client = getSupabaseServerClient();

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to manage charge templates');
    }

    // Verify template belongs to the account
    const { data: template } = await client
      .from('charge_templates')
      .select('id, lsp_account_id')
      .eq('id', templateId)
      .eq('lsp_account_id', accountId)
      .single();

    if (!template) {
      throw new Error('Template not found');
    }

    // Import the version service
    const { createTemplateVersionService } = await import('./template-version.service');
    const service = createTemplateVersionService(client);

    // Create version
    const versionId = await service.createVersion(templateId, changeSummary);

    if (!versionId) {
      throw new Error('Failed to create template version');
    }

    return { success: true, data: { versionId } };
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid(),
      accountId: z.string().uuid(),
      changeSummary: z.string().optional(),
    }),
  }
);

/**
 * Get the next version number for a template
 */
export const getNextVersionNumberAction = enhanceAction(
  async function ({ templateId, accountId }, user) {
    const client = getSupabaseServerClient();

    // Import the version service
    const { createTemplateVersionService } = await import('./template-version.service');
    const service = createTemplateVersionService(client);

    const latestVersion = await service.getLatestVersion(templateId);
    const nextVersionNumber = (latestVersion?.version_number ?? 0) + 1;

    return { success: true, data: { nextVersionNumber } };
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid(),
      accountId: z.string().uuid(),
    }),
  }
);

/**
 * Get rate cards affected by a template change
 */
export const getAffectedRateCardsAction = enhanceAction(
  async function ({ templateId, accountId }, user) {
    const client = getSupabaseServerClient();

    // Import the impact service
    const { createRateCardImpactService } = await import('./rate-card-impact.service');
    const service = createRateCardImpactService(client);

    const impactData = await service.getAffectedRateCards(templateId);

    return { success: true, data: impactData };
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid(),
      accountId: z.string().uuid(),
    }),
  }
);

/**
 * Get users affected by a template change
 */
export const getAffectedUsersCountAction = enhanceAction(
  async function ({ templateId, accountId }, user) {
    const client = getSupabaseServerClient();

    // Import the impact service
    const { createRateCardImpactService } = await import('./rate-card-impact.service');
    const service = createRateCardImpactService(client);

    const users = await service.getAffectedUsers(templateId);

    // Filter out duplicate users
    const uniqueUsers = Array.from(new Map(users.map(u => [u.user_id, u])).values());

    return { success: true, data: { count: uniqueUsers.length, users: uniqueUsers } };
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid(),
      accountId: z.string().uuid(),
    }),
  }
);

/**
 * Save template changes with versioning and optional notifications
 */
export const saveTemplateWithVersionAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const {
      templateId,
      accountId,
      changeSummary,
      notifyUsers,
      templateUpdates,
      charges,
      transport_modes,
      container_type_ids,
      container_size_ids,
      // Phase 1 multi-select location arrays
      origin_location_codes,
      pol_codes,
      pod_codes,
      destination_location_codes,
      origin_country_codes,
      destination_country_codes,
    } = data;

    // Check permission
    if (!(await checkPermission(client, user.id, accountId))) {
      throw new Error('You do not have permission to manage charge templates');
    }

    // Verify template belongs to the account
    const { data: template } = await client
      .from('charge_templates')
      .select('id, name, lsp_account_id')
      .eq('id', templateId)
      .eq('lsp_account_id', accountId)
      .single();

    if (!template) {
      throw new Error('Template not found');
    }

    // Import services
    const { createTemplateVersionService } = await import('./template-version.service');
    const { createRateCardImpactService } = await import('./rate-card-impact.service');

    const versionService = createTemplateVersionService(client);
    const impactService = createRateCardImpactService(client);

    // Create version before update
    const versionId = await versionService.createVersion(templateId, changeSummary);

    if (!versionId) {
      console.error('Failed to create template version, proceeding with update anyway');
    }

    // Update template basic fields
    if (templateUpdates && Object.keys(templateUpdates).length > 0) {
      const updateData: Record<string, unknown> = {
        ...templateUpdates,
        updated_by: user.id,
      };

      if (transport_modes && transport_modes.length > 0) {
        updateData.transport_mode = transport_modes[0];
      }
      if (container_type_ids && container_type_ids.length > 0) {
        updateData.container_type_id = container_type_ids[0];
      }
      if (container_size_ids && container_size_ids.length > 0) {
        updateData.container_size_id = container_size_ids[0];
      }

      const { error: updateError } = await client
        .from('charge_templates')
        .update(updateData)
        .eq('id', templateId);

      if (updateError) {
        console.error('Error updating template:', updateError);
        throw new Error('Failed to update template');
      }
    }

    // Update transport modes junction
    if (transport_modes !== undefined) {
      await client
        .from('charge_template_transport_modes')
        .delete()
        .eq('template_id', templateId);

      if (transport_modes.length > 0) {
        await client
          .from('charge_template_transport_modes')
          .insert(transport_modes.map((mode: string) => ({
            template_id: templateId,
            transport_mode: mode as any,
          })));
      }
    }

    // Update container types junction
    if (container_type_ids !== undefined) {
      await client
        .from('charge_template_container_types')
        .delete()
        .eq('template_id', templateId);

      if (container_type_ids.length > 0) {
        await client
          .from('charge_template_container_types')
          .insert(container_type_ids.map((typeId: string) => ({
            template_id: templateId,
            container_type_id: typeId,
          })));
      }
    }

    // Update container sizes junction
    if (container_size_ids !== undefined) {
      await client
        .from('charge_template_container_sizes')
        .delete()
        .eq('template_id', templateId);

      if (container_size_ids.length > 0) {
        await client
          .from('charge_template_container_sizes')
          .insert(container_size_ids.map((sizeId: string) => ({
            template_id: templateId,
            container_size_id: sizeId,
          })));
      }
    }

    // Update Phase 1 multi-select location junction tables
    const locationJunctionUpdates = [
      { table: 'charge_template_origins' as const, values: origin_location_codes, key: 'location_code' as const },
      { table: 'charge_template_pols' as const, values: pol_codes, key: 'port_code' as const },
      { table: 'charge_template_pods' as const, values: pod_codes, key: 'port_code' as const },
      { table: 'charge_template_destinations' as const, values: destination_location_codes, key: 'location_code' as const },
      { table: 'charge_template_origin_countries' as const, values: origin_country_codes, key: 'country_code' as const },
      { table: 'charge_template_destination_countries' as const, values: destination_country_codes, key: 'country_code' as const },
    ];

    for (const { table, values, key } of locationJunctionUpdates) {
      if (values !== undefined) {
        await client.from(table).delete().eq('template_id', templateId);

        if (values.length > 0) {
          const inserts = values.map((val: string) => ({
            template_id: templateId,
            [key]: val,
          }));

          await client.from(table).insert(inserts as any);
        }

        // Update legacy single column
        const legacyColumnMap: Record<string, string> = {
          charge_template_origins: 'origin_location_code',
          charge_template_pols: 'pol_code',
          charge_template_pods: 'pod_code',
          charge_template_destinations: 'destination_location_code',
          charge_template_origin_countries: 'origin_country_code',
          charge_template_destination_countries: 'destination_country_code',
        };
        const legacyColumn = legacyColumnMap[table];
        if (legacyColumn) {
          await client
            .from('charge_templates')
            .update({ [legacyColumn]: values[0] || null } as any)
            .eq('id', templateId);
        }
      }
    }

    // Update charges if provided
    if (charges !== undefined) {
      // Delete existing charges
      await client
        .from('charge_template_charges')
        .delete()
        .eq('template_id', templateId);

      // Insert new charges
      if (charges.length > 0) {
        for (let index = 0; index < charges.length; index++) {
          const charge = charges[index];
          if (!charge) continue;

          const { data: insertedCharge, error: chargeError } = await client
            .from('charge_template_charges')
            .insert({
              template_id: templateId,
              charge_code_id: charge.charge_code_id || null,
              uom: charge.uom,
              currency: charge.currency,
              amount: charge.amount,
              description: charge.description || null,
              sort_order: charge.sort_order ?? index,
              base_charge_code_ids: charge.base_charge_code_ids ?? [],
            })
            .select()
            .single();

          if (chargeError) {
            console.error('Error creating template charge:', chargeError);
            throw new Error('Failed to update template charges');
          }

          // Insert tax associations for this charge
          if (charge.taxes && charge.taxes.length > 0 && insertedCharge) {
            const taxInserts = charge.taxes.map((tax: ChargeTax) => ({
              charge_id: insertedCharge.id,
              tax_type_id: tax.tax_type_id,
              override_rate: tax.override_rate ?? null,
            }));

            const { error: taxError } = await client
              .from('charge_template_charge_taxes')
              .insert(taxInserts);

            if (taxError) {
              console.error('Error creating charge tax associations:', taxError);
            }
          }
        }
      }
    }

    // Send notifications if requested
    if (notifyUsers) {
      const { rateCards } = await impactService.getAffectedRateCards(templateId);
      const linkedCount = rateCards.filter(rc => rc.is_linked).length;

      // The permission check and the template-belongs-to-account check above have already passed.
      // The admin client is used only for the insert: signed-in sessions cannot write notifications.
      const { getSupabaseServerAdminClient } = await import('@kit/supabase/server-admin-client');

      await impactService.notifyAffectedUsers(
        templateId,
        template.name,
        changeSummary || 'Template updated',
        linkedCount,
        getSupabaseServerAdminClient()
      );
    }

    return { success: true, data: { versionId } };
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid(),
      accountId: z.string().uuid(),
      changeSummary: z.string().max(500).optional(),
      notifyUsers: z.boolean().default(false),
      templateUpdates: z.object({
        name: z.string().min(1).max(255).optional(),
        origin_location_code: z.string().nullable().optional(),
        pol_code: z.string().nullable().optional(),
        pod_code: z.string().nullable().optional(),
        destination_location_code: z.string().nullable().optional(),
        origin_country_code: z.string().max(3).nullable().optional(),
        destination_country_code: z.string().max(3).nullable().optional(),
        is_active: z.boolean().optional(),
      }).optional(),
      // Phase 1 multi-select location arrays
      origin_location_codes: z.array(z.string()).max(50).optional(),
      pol_codes: z.array(z.string()).max(50).optional(),
      pod_codes: z.array(z.string()).max(50).optional(),
      destination_location_codes: z.array(z.string()).max(50).optional(),
      origin_country_codes: z.array(z.string().max(3)).max(50).optional(),
      destination_country_codes: z.array(z.string().max(3)).max(50).optional(),
      transport_modes: z.array(z.string()).optional(),
      container_type_ids: z.array(z.string().uuid()).optional(),
      container_size_ids: z.array(z.string().uuid()).optional(),
      charges: z.array(z.object({
        charge_code_id: z.string().uuid().nullable().optional(),
        uom: z.string(),
        currency: z.string(),
        amount: z.number(),
        description: z.string().nullable().optional(),
        sort_order: z.number().optional(),
        taxes: z.array(z.object({
          tax_type_id: z.string().uuid(),
          override_rate: z.number().nullable().optional(),
        })).optional(),
        base_charge_code_ids: z.array(z.string().uuid()).optional(),
      })).optional(),
    }),
  }
);

// ─── Phase 5: Publish & Propagate Actions ───

const PublishTemplateSchema = z.object({
  templateId: z.string().uuid(),
  notes: z.string().optional(),
  rateCardIds: z.array(z.string().uuid()).optional(),
});

/**
 * Get impact preview before publishing a template.
 */
export const getPublishImpactAction = enhanceAction(
  async function (data) {
    const { getTemplatePublishImpact } = await import('./template-propagation.service');
    return getTemplatePublishImpact(data.templateId);
  },
  {
    auth: true,
    schema: z.object({ templateId: z.string().uuid() }),
  }
);

/**
 * Publish a template and propagate changes to all linked rate cards.
 * Creates v+1 for approved rate cards, updates drafts in place.
 * Preserves manually overridden charges (UC-5.2).
 */
export const publishTemplateAction = enhanceAction(
  async function (data) {
    const { publishAndPropagateTemplate } = await import('./template-propagation.service');
    return publishAndPropagateTemplate(data.templateId, data.notes, data.rateCardIds);
  },
  {
    auth: true,
    schema: PublishTemplateSchema,
  }
);

// ─── Phase 5b: Backfill Linking Actions ───

/**
 * Preview which existing rate card charges can be linked to a template.
 * Shows matching charges that share the same charge codes and geographic scope
 * but are not yet linked to any template.
 */
export const getLinkableChargesPreviewAction = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();
    const { data: matches, error } = await (client as any).rpc(
      'find_linkable_charges_for_template',
      { p_template_id: data.templateId },
    );

    if (error) {
      console.error('Error finding linkable charges:', error);
      return { charges: [], rateCardCount: 0, chargeCount: 0 };
    }

    const rows = Array.isArray(matches) ? matches : [];
    const rateCardIds = new Set(rows.map((r: any) => r.rate_card_id));

    return {
      charges: rows,
      rateCardCount: rateCardIds.size,
      chargeCount: rows.length,
    };
  },
  {
    auth: true,
    schema: z.object({ templateId: z.string().uuid() }),
  }
);

/**
 * Backfill link existing rate card charges to a template.
 * Sets charge_template_id and is_template_linked WITHOUT changing amounts.
 * Optionally accepts specific charge IDs; if omitted, links all matching.
 */
export const backfillLinkTemplateAction = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();
    const { data: result, error } = await (client as any).rpc(
      'backfill_link_template_charges',
      {
        p_template_id: data.templateId,
        p_charge_ids: data.chargeIds?.length ? data.chargeIds : null,
      },
    );

    if (error) {
      console.error('Error backfill linking charges:', error);
      return { success: false, error: error.message, linked_count: 0, rate_cards_affected: 0 };
    }

    return result;
  },
  {
    auth: true,
    schema: z.object({
      templateId: z.string().uuid(),
      chargeIds: z.array(z.string().uuid()).optional(),
    }),
  }
);
