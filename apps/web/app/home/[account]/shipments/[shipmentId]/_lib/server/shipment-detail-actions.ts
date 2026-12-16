'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { updateShipment } from '../../../_lib/server/shipment-mutations';

// ----------------------------------------------------------------
// Shared types
// ----------------------------------------------------------------

export interface AuditLogEntry {
  id: string;
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
  changedByName: string | null;
  changeSource: 'manual' | 'template' | 'system';
  reason: string | null;
  createdAt: string;
}

export interface EtaHistoryEntry {
  id: string;
  fieldName: string;
  previousValue: string | null;
  newValue: string;
  isInitial: boolean;
  changedByName: string | null;
  changeSource: 'manual' | 'template' | 'system';
  createdAt: string;
}

// ----------------------------------------------------------------
// fetchAuditLogAction
// ----------------------------------------------------------------

const FetchAuditLogSchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(50).default(20),
});

/**
 * fetchAuditLogAction — paginated audit log entries for a shipment.
 *
 * Returns newest-first entries with a hasMore flag for load-more pagination.
 * Joins changed_by UUID to account names via a secondary accounts query.
 */
export const fetchAuditLogAction = enhanceAction(
  async function (data): Promise<{ entries: AuditLogEntry[]; hasMore: boolean }> {
    const { shipmentId, accountId, offset, limit } = data;

    const client = getSupabaseServerClient();

    // Fetch one extra row to detect if there are more entries beyond the current page
    const { data: rows, error } = await client
      .from('shipment_audit_log')
      .select('id, field_name, old_value, new_value, changed_by, change_source, reason, created_at')
      .eq('shipment_id', shipmentId)
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);

    if (error) {
      throw new Error(`Failed to fetch audit log: ${error.message}`);
    }

    const hasMore = (rows?.length ?? 0) > limit;
    const pageRows = (rows ?? []).slice(0, limit);

    // Collect unique user IDs to resolve names
    const userIds = [...new Set(pageRows.map((r) => r.changed_by).filter(Boolean) as string[])];

    let nameMap: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: accounts } = await client
        .from('accounts')
        .select('id, name')
        .in('id', userIds);

      if (accounts) {
        nameMap = Object.fromEntries(accounts.map((a) => [a.id, a.name]));
      }
    }

    const entries: AuditLogEntry[] = pageRows.map((row) => ({
      id: row.id,
      fieldName: row.field_name,
      oldValue: row.old_value ?? null,
      newValue: row.new_value ?? null,
      changedByName: row.changed_by ? (nameMap[row.changed_by] ?? null) : null,
      changeSource: (row.change_source as 'manual' | 'template' | 'system') ?? 'manual',
      reason: row.reason ?? null,
      createdAt: row.created_at ?? '',
    }));

    return { entries, hasMore };
  },
  {
    auth: true,
    schema: FetchAuditLogSchema,
  },
);

// ----------------------------------------------------------------
// fetchEtaHistoryAction
// ----------------------------------------------------------------

const FetchEtaHistorySchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
});

/**
 * fetchEtaHistoryAction — all ETD/ETA change history for a shipment.
 *
 * Returns newest-first entries. No pagination — ETA history is typically
 * short (< 20 entries per shipment).
 */
export const fetchEtaHistoryAction = enhanceAction(
  async function (data): Promise<EtaHistoryEntry[]> {
    const { shipmentId, accountId } = data;

    const client = getSupabaseServerClient();

    const { data: rows, error } = await client
      .from('shipment_eta_history')
      .select(
        'id, field_name, previous_value, new_value, is_initial, changed_by, change_source, created_at',
      )
      .eq('shipment_id', shipmentId)
      .eq('account_id', accountId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to fetch ETA history: ${error.message}`);
    }

    // Collect unique user IDs to resolve names
    const userIds = [
      ...new Set((rows ?? []).map((r) => r.changed_by).filter(Boolean) as string[]),
    ];

    let nameMap: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: accounts } = await client
        .from('accounts')
        .select('id, name')
        .in('id', userIds);

      if (accounts) {
        nameMap = Object.fromEntries(accounts.map((a) => [a.id, a.name]));
      }
    }

    return (rows ?? []).map((row) => ({
      id: row.id,
      fieldName: row.field_name ?? '',
      previousValue: row.previous_value ?? null,
      newValue: row.new_value,
      isInitial: row.is_initial ?? false,
      changedByName: row.changed_by ? (nameMap[row.changed_by] ?? null) : null,
      changeSource: (row.change_source as 'manual' | 'template' | 'system') ?? 'manual',
      createdAt: row.created_at ?? '',
    }));
  },
  {
    auth: true,
    schema: FetchEtaHistorySchema,
  },
);

// ----------------------------------------------------------------
// editShipmentAction
// ----------------------------------------------------------------

const EditShipmentSchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
  originLocation: z.string().max(255).optional(),
  destinationLocation: z.string().max(255).optional(),
  // Port codes from the searchable picker (resolved to name + code server-side).
  originLocationCode: z.string().max(20).optional(),
  destinationLocationCode: z.string().max(20).optional(),
  notes: z.string().optional(),
  status: z
    .enum(['created', 'booked', 'in_transit', 'arrived', 'customs', 'delivered', 'completed'])
    .optional(),
});

/**
 * editShipmentAction — edit shipment fields from the detail page.
 * CORE-05: Edit destination, notes, status.
 * Calls updateShipment from shipment-mutations.ts and revalidates the detail page cache.
 */
export const editShipmentAction = enhanceAction(
  async function (data, user) {
    const {
      shipmentId,
      accountId,
      originLocation,
      destinationLocation,
      originLocationCode,
      destinationLocationCode,
      notes,
      status,
    } = data;

    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    await updateShipment(
      {
        shipmentId,
        accountId,
        originLocation,
        destinationLocation,
        originLocationCode,
        destinationLocationCode,
        notes,
        status,
      },
      user.id,
    );

    // Revalidate both detail and list page caches
    revalidatePath(`/home/[account]/shipments/${shipmentId}`, 'page');
    revalidatePath('/home/[account]/shipments', 'page');

    return { success: true };
  },
  {
    auth: true,
    schema: EditShipmentSchema,
  },
);
