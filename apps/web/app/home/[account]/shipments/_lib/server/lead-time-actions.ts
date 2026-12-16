'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { batchRecalculateAccountRisk } from './risk-engine';

// ----------------------------------------------------------------
// Schemas
// ----------------------------------------------------------------

const GetLeadTimeConfigSchema = z.object({
  accountId: z.string().uuid(),
});

const UpdateLeadTimeConfigSchema = z.object({
  accountId: z.string().uuid(),
  originDays: z.number().int().min(1).max(365),
  p2pDays: z.number().int().min(1).max(365).nullable(),
  destinationDays: z.number().int().min(1).max(365),
  riskThresholdDays: z.number().int().min(1).max(90),
  laneOrigin: z.string().max(10).optional(),
  laneDestination: z.string().max(10).optional(),
});

// ----------------------------------------------------------------
// getOrCreateLeadTimeConfigAction
// ----------------------------------------------------------------

/**
 * Returns the existing lead time config for an account, or creates one with
 * default values (origin=21, destination=7, threshold=7) if none exists.
 *
 * This is the canonical "first access" entry point for the settings dialog.
 */
export const getOrCreateLeadTimeConfigAction = enhanceAction(
  async function (data) {
    const { accountId } = data;

    const client = getSupabaseServerClient();

    // Fail-fast account access check
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    // Try to fetch existing config
    const { data: existing, error: fetchError } = await client
      .from('shipment_lead_time_config')
      .select('*')
      .eq('account_id', accountId)
      .maybeSingle();

    if (fetchError) {
      throw fetchError;
    }

    if (existing) {
      return existing;
    }

    // Insert with Lovisa-confirmed defaults
    const { data: created, error: insertError } = await client
      .from('shipment_lead_time_config')
      .insert({
        account_id: accountId,
        origin_days: 21,
        destination_days: 7,
        risk_threshold_days: 7,
        p2p_days: null,
        lane_origin: null,
        lane_destination: null,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      throw insertError ?? new Error('Failed to create lead time config');
    }

    return created;
  },
  {
    auth: true,
    schema: GetLeadTimeConfigSchema,
  },
);

// ----------------------------------------------------------------
// updateLeadTimeConfigAction
// ----------------------------------------------------------------

/**
 * Upserts the lead time config for an account and triggers a batch
 * recalculation of target_delivery_date and risk flags for all shipments.
 *
 * Returns { success: true, updatedCount: number } where updatedCount is the
 * number of shipments that were recalculated.
 */
export const updateLeadTimeConfigAction = enhanceAction(
  async function (data, user) {
    const {
      accountId,
      originDays,
      p2pDays,
      destinationDays,
      riskThresholdDays,
      laneOrigin,
      laneDestination,
    } = data;

    const client = getSupabaseServerClient();

    // Fail-fast account access check
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    // Upsert the config
    const { error: upsertError } = await client
      .from('shipment_lead_time_config')
      .upsert(
        {
          account_id: accountId,
          origin_days: originDays,
          p2p_days: p2pDays,
          destination_days: destinationDays,
          risk_threshold_days: riskThresholdDays,
          lane_origin: laneOrigin ?? null,
          lane_destination: laneDestination ?? null,
        },
        { onConflict: 'account_id' },
      );

    if (upsertError) {
      throw upsertError;
    }

    // Batch recalculate all shipments in the account
    const result = await batchRecalculateAccountRisk(client, accountId, user.id);

    // Revalidate the shipment list page
    revalidatePath('/home/[account]/shipments', 'page');

    return { success: true, updatedCount: result.updatedCount };
  },
  {
    auth: true,
    schema: UpdateLeadTimeConfigSchema,
  },
);
