'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// Schema for getting tolerance settings
const GetToleranceSettingsSchema = z.object({
  accountId: z.string().uuid(),
});

// Schema for updating account-level default tolerance
const UpdateAccountToleranceSchema = z.object({
  accountId: z.string().uuid(),
  tolerancePercent: z.number().min(0).max(100),
  toleranceFixed: z.number().min(0),
  strategy: z.enum(['whichever_greater', 'percentage_only', 'fixed_only']),
});

// Schema for upserting a vendor tolerance override
const UpsertVendorToleranceSchema = z.object({
  accountId: z.string().uuid(),
  vendorAccountId: z.string().uuid(),
  tolerancePercent: z.number().min(0).max(100),
  toleranceFixed: z.number().min(0),
  strategy: z.enum(['whichever_greater', 'percentage_only', 'fixed_only']),
  notes: z.string().optional(),
});

// Schema for deleting a vendor tolerance override
const DeleteVendorToleranceSchema = z.object({
  accountId: z.string().uuid(),
  vendorAccountId: z.string().uuid(),
});

/**
 * @name getToleranceSettingsAction
 * @description Get the current account-level tolerance defaults and all vendor overrides
 */
export const getToleranceSettingsAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Check permissions
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'rate_cards.manage',
    });

    if (!hasPermission) {
      throw new Error('You do not have permission to view tolerance settings');
    }

    // Fetch account-level default tolerance from rate_matching_rules
    const { data: matchingRule, error: ruleError } = await client
      .from('rate_matching_rules')
      .select('id, match_config')
      .eq('account_id', data.accountId)
      .eq('is_active', true)
      .order('priority', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (ruleError) {
      console.error('Error fetching rate matching rules:', ruleError);
      throw new Error('Failed to fetch tolerance settings');
    }

    // Extract tolerance config from match_config JSONB
    const matchConfig = (matchingRule?.match_config ?? {}) as Record<string, unknown>;
    const toleranceConfig = (matchConfig.tolerance ?? {}) as Record<string, unknown>;

    const accountDefaults = {
      ruleId: matchingRule?.id ?? null,
      tolerancePercent: (toleranceConfig.rate_variance_percent as number) ?? 5,
      toleranceFixed: (toleranceConfig.amount_variance_fixed as number) ?? 10,
      strategy: (toleranceConfig.strategy as string) ?? 'whichever_greater',
    };

    // Fetch vendor-specific overrides
    const { data: vendorOverrides, error: overridesError } = await (client as any)
      .from('vendor_tolerance_overrides')
      .select(`
        id,
        vendor_account_id,
        tolerance_percent,
        tolerance_fixed,
        tolerance_strategy,
        is_active,
        notes,
        created_at,
        updated_at
      `)
      .eq('account_id', data.accountId)
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (overridesError) {
      console.error('Error fetching vendor overrides:', overridesError);
      throw new Error('Failed to fetch vendor tolerance overrides');
    }

    // Fetch vendor account names for display
    const vendorIds = (vendorOverrides ?? []).map(
      (v: { vendor_account_id: string }) => v.vendor_account_id,
    );
    let vendorNames: Record<string, string> = {};

    if (vendorIds.length > 0) {
      const { data: vendorAccounts } = await client
        .from('accounts')
        .select('id, name')
        .in('id', vendorIds);

      if (vendorAccounts) {
        vendorNames = vendorAccounts.reduce(
          (acc: Record<string, string>, v: { id: string; name: string }) => {
            acc[v.id] = v.name;
            return acc;
          },
          {},
        );
      }
    }

    return {
      success: true,
      data: {
        accountDefaults,
        vendorOverrides: (vendorOverrides ?? []).map((override: any) => ({
          id: override.id,
          vendorAccountId: override.vendor_account_id,
          vendorName: vendorNames[override.vendor_account_id] ?? 'Unknown Vendor',
          tolerancePercent: override.tolerance_percent,
          toleranceFixed: override.tolerance_fixed,
          strategy: override.tolerance_strategy,
          isActive: override.is_active,
          notes: override.notes,
          createdAt: override.created_at,
          updatedAt: override.updated_at,
        })),
      },
    };
  },
  {
    auth: true,
    schema: GetToleranceSettingsSchema,
  },
);

/**
 * @name updateAccountToleranceAction
 * @description Update the account-level default tolerance in rate_matching_rules.match_config
 */
export const updateAccountToleranceAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Check permissions
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'rate_cards.manage',
    });

    if (!hasPermission) {
      throw new Error('You do not have permission to update tolerance settings');
    }

    // Get existing rate matching rule
    const { data: existingRule, error: fetchError } = await client
      .from('rate_matching_rules')
      .select('id, match_config')
      .eq('account_id', data.accountId)
      .eq('is_active', true)
      .order('priority', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fetchError) {
      console.error('Error fetching rate matching rule:', fetchError);
      throw new Error('Failed to fetch existing tolerance settings');
    }

    const updatedTolerance = {
      rate_variance_percent: data.tolerancePercent,
      amount_variance_fixed: data.toleranceFixed,
      strategy: data.strategy,
    };

    if (existingRule) {
      // Update existing rule's match_config
      const currentConfig = (existingRule.match_config ?? {}) as Record<string, unknown>;
      const updatedConfig = {
        ...currentConfig,
        tolerance: updatedTolerance,
      };

      const { error: updateError } = await client
        .from('rate_matching_rules')
        .update({ match_config: updatedConfig })
        .eq('id', existingRule.id);

      if (updateError) {
        console.error('Error updating tolerance settings:', updateError);
        throw new Error('Failed to update tolerance settings');
      }
    } else {
      // Create a new rate matching rule with tolerance config
      const { error: insertError } = await client
        .from('rate_matching_rules')
        .insert({
          account_id: data.accountId,
          rule_name: 'Default Matching Rule',
          rule_type: 'standard',
          match_config: { tolerance: updatedTolerance },
          is_active: true,
          priority: 1,
        });

      if (insertError) {
        console.error('Error creating rate matching rule:', insertError);
        throw new Error('Failed to create tolerance settings');
      }
    }

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateAccountToleranceSchema,
  },
);

/**
 * @name upsertVendorToleranceAction
 * @description Create or update a vendor-specific tolerance override
 */
export const upsertVendorToleranceAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Check permissions
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'rate_cards.manage',
    });

    if (!hasPermission) {
      throw new Error('You do not have permission to manage vendor tolerance overrides');
    }

    // Check if an override already exists for this vendor
    const { data: existing, error: fetchError } = await (client as any)
      .from('vendor_tolerance_overrides')
      .select('id')
      .eq('account_id', data.accountId)
      .eq('vendor_account_id', data.vendorAccountId)
      .maybeSingle();

    if (fetchError) {
      console.error('Error checking existing override:', fetchError);
      throw new Error('Failed to check existing vendor tolerance override');
    }

    if (existing) {
      // Update existing
      const { error: updateError } = await (client as any)
        .from('vendor_tolerance_overrides')
        .update({
          tolerance_percent: data.tolerancePercent,
          tolerance_fixed: data.toleranceFixed,
          tolerance_strategy: data.strategy,
          notes: data.notes ?? null,
          is_active: true,
        })
        .eq('id', existing.id);

      if (updateError) {
        console.error('Error updating vendor tolerance override:', updateError);
        throw new Error('Failed to update vendor tolerance override');
      }
    } else {
      // Insert new
      const { error: insertError } = await (client as any)
        .from('vendor_tolerance_overrides')
        .insert({
          account_id: data.accountId,
          vendor_account_id: data.vendorAccountId,
          tolerance_percent: data.tolerancePercent,
          tolerance_fixed: data.toleranceFixed,
          tolerance_strategy: data.strategy,
          notes: data.notes ?? null,
          is_active: true,
        });

      if (insertError) {
        console.error('Error creating vendor tolerance override:', insertError);
        throw new Error('Failed to create vendor tolerance override');
      }
    }

    return { success: true };
  },
  {
    auth: true,
    schema: UpsertVendorToleranceSchema,
  },
);

/**
 * @name deleteVendorToleranceAction
 * @description Remove a vendor-specific tolerance override (soft delete by setting is_active = false)
 */
export const deleteVendorToleranceAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Check permissions
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'rate_cards.manage',
    });

    if (!hasPermission) {
      throw new Error('You do not have permission to manage vendor tolerance overrides');
    }

    const { error } = await (client as any)
      .from('vendor_tolerance_overrides')
      .update({ is_active: false })
      .eq('account_id', data.accountId)
      .eq('vendor_account_id', data.vendorAccountId);

    if (error) {
      console.error('Error deleting vendor tolerance override:', error);
      throw new Error('Failed to delete vendor tolerance override');
    }

    return { success: true };
  },
  {
    auth: true,
    schema: DeleteVendorToleranceSchema,
  },
);
