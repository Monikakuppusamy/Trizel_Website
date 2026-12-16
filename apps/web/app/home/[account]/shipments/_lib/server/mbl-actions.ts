'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  createMasterBill,
  updateMasterBill,
  linkShipmentToMbl,
  unlinkShipmentFromMbl,
} from './mbl-mutations';

// ----------------------------------------------------------------
// Zod Schemas
// ----------------------------------------------------------------

const CreateMblSchema = z.object({
  accountId: z.string().uuid(),
  mblNumber: z
    .string()
    .min(1, 'MBL number is required')
    .max(50, 'MBL number must be 50 characters or less'),
  bookingNumber: z.string().max(50).optional(),
  carrier: z.string().max(100).optional(),
  vessel: z.string().max(100).optional(),
  voyage: z.string().max(50).optional(),
  route: z.string().max(255).optional(),
  portOfLoading: z.string().max(100).optional(),
  portOfDischarge: z.string().max(100).optional(),
  notes: z.string().optional(),
});

const UpdateMblSchema = z.object({
  masterBillId: z.string().uuid(),
  accountId: z.string().uuid(),
  carrier: z.string().max(100).optional(),
  vessel: z.string().max(100).optional(),
  voyage: z.string().max(50).optional(),
  route: z.string().max(255).optional(),
  portOfLoading: z.string().max(100).optional(),
  portOfDischarge: z.string().max(100).optional(),
  bookingNumber: z.string().max(50).optional(),
  notes: z.string().optional(),
  // Vessel milestones (YYYY-MM-DD or null to clear)
  etd: z.string().nullable().optional(),
  atd: z.string().nullable().optional(),
  eta: z.string().nullable().optional(),
  ata: z.string().nullable().optional(),
  // Required for audit trail
  reason: z.string().min(10, 'Reason must be at least 10 characters'),
});

const LinkShipmentSchema = z.object({
  shipmentId: z.string().uuid(),
  masterBillId: z.string().uuid(),
  accountId: z.string().uuid(),
});

const UnlinkShipmentSchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
});

// ----------------------------------------------------------------
// Server Actions
// ----------------------------------------------------------------

/**
 * createMblAction - Creates a new Master Bill of Lading.
 *
 * Validates input via Zod, checks account access, then delegates
 * to createMasterBill mutation which handles duplicate checking
 * and audit trail creation.
 */
export const createMblAction = enhanceAction(
  async function (data, user) {
    const { accountId, ...rest } = data;

    // Verify user has access to this account
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    const result = await createMasterBill(
      { accountId, ...rest },
      user.id,
    );

    revalidatePath('/home/[account]/shipments', 'page');

    return { success: true, id: result.id, mbl_number: result.mbl_number };
  },
  {
    auth: true,
    schema: CreateMblSchema,
  },
);

/**
 * updateMblAction - Updates an existing Master Bill of Lading.
 *
 * Handles milestone updates with ETA history versioning and
 * comprehensive audit logging. Status auto-derived by DB trigger.
 */
export const updateMblAction = enhanceAction(
  async function (data, user) {
    const { accountId, ...rest } = data;

    // Verify user has access to this account
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    await updateMasterBill(
      { accountId, ...rest },
      user.id,
    );

    revalidatePath('/home/[account]/shipments', 'page');

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateMblSchema,
  },
);

/**
 * linkShipmentToMblAction - Links a shipment (HBL) to a Master Bill.
 *
 * Creates audit trail on the shipment recording the link.
 */
export const linkShipmentToMblAction = enhanceAction(
  async function (data, user) {
    const { shipmentId, masterBillId, accountId } = data;

    // Verify user has access to this account
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    await linkShipmentToMbl(shipmentId, masterBillId, accountId, user.id);

    revalidatePath('/home/[account]/shipments', 'page');

    return { success: true };
  },
  {
    auth: true,
    schema: LinkShipmentSchema,
  },
);

/**
 * unlinkShipmentFromMblAction - Unlinks a shipment (HBL) from its Master Bill.
 *
 * Records the unlink in the shipment's audit trail.
 */
export const unlinkShipmentFromMblAction = enhanceAction(
  async function (data, user) {
    const { shipmentId, accountId } = data;

    // Verify user has access to this account
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    await unlinkShipmentFromMbl(shipmentId, accountId, user.id);

    revalidatePath('/home/[account]/shipments', 'page');

    return { success: true };
  },
  {
    auth: true,
    schema: UnlinkShipmentSchema,
  },
);
