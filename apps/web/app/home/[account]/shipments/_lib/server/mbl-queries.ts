import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Tables } from '@kit/supabase/database';

import type {
  AuditLogEntry,
  EtaHistoryEntry,
} from '~/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-actions';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export type MasterBillRow = Tables<'master_bills'>;

export interface MblLinkedHbl {
  id: string;
  shipment_number: string | null;
  po_number: string | null;
  status: string;
  is_at_risk: boolean;
  phase: string;
  eta: string | null;
}

export interface MblLinkedContainer {
  id: string;
  container_number: string;
  container_type: string | null;
  seal_number: string | null;
  shipment_id: string;
  shipment_number: string | null;
  empty_pickup_date: string | null;
  container_loading_date: string | null;
  gate_in_date: string | null;
}

export interface MasterBillDetail extends MasterBillRow {
  linked_hbls: MblLinkedHbl[];
  linked_containers: MblLinkedContainer[];
  eta_history: EtaHistoryEntry[];
  audit_log: AuditLogEntry[];
}

export interface MasterBillListItem {
  id: string;
  mbl_number: string;
  carrier: string | null;
  vessel: string | null;
  voyage: string | null;
  route: string | null;
  status: string;
  etd: string | null;
  eta: string | null;
  ata: string | null;
  atd: string | null;
  last_modified: string;
  linked_hbls: MblLinkedHbl[];
}

// ----------------------------------------------------------------
// Query functions
// ----------------------------------------------------------------

/**
 * Fetch full MBL detail with linked HBLs, containers, ETA history, and audit log.
 * Throws if the MBL is not found or does not belong to the account.
 */
export async function getMasterBill(
  id: string,
  accountId: string,
): Promise<MasterBillDetail> {
  const client = getSupabaseServerClient();

  // Phase 1: Fetch MBL row, linked HBLs, ETA history, and audit log in parallel
  const [mblResult, hblResult, etaResult, auditResult] = await Promise.all([
    // MBL row
    client
      .from('master_bills')
      .select('*')
      .eq('id', id)
      .eq('account_id', accountId)
      .single(),

    // Linked HBLs (shipments linked to this MBL)
    client
      .from('shipments')
      .select(
        'id, shipment_number, po_number, status, is_at_risk, phase, eta',
      )
      .eq('master_bill_id', id)
      .eq('account_id', accountId),

    // ETA history for this MBL
    client
      .from('shipment_eta_history')
      .select(
        'id, field_name, previous_value, new_value, is_initial, changed_by, change_source, created_at',
      )
      .eq('master_bill_id', id)
      .order('created_at', { ascending: false }),

    // Audit log for this MBL (limit 50)
    client
      .from('shipment_audit_log')
      .select(
        'id, field_name, old_value, new_value, changed_by, change_source, reason, created_at',
      )
      .eq('master_bill_id', id)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  if (mblResult.error || !mblResult.data) {
    throw new Error(`Master Bill not found: ${id}`);
  }

  const mbl = mblResult.data;
  const hbls = hblResult.data ?? [];
  const etaRows = etaResult.data ?? [];
  const auditRows = auditResult.data ?? [];

  // Phase 2: Fetch containers for linked HBLs (depends on HBL IDs)
  const hblIds = hbls.map((h) => h.id);
  let containerRows: Array<{
    id: string;
    container_number: string;
    container_type: string | null;
    seal_number: string | null;
    shipment_id: string;
    empty_pickup_date: string | null;
    container_loading_date: string | null;
    gate_in_date: string | null;
  }> = [];

  if (hblIds.length > 0) {
    const { data: containers } = await client
      .from('shipment_containers')
      .select(
        'id, container_number, container_type, seal_number, shipment_id, empty_pickup_date, container_loading_date, gate_in_date',
      )
      .in('shipment_id', hblIds);

    containerRows = containers ?? [];
  }

  // Build shipment_number lookup from HBLs
  const hblNumberMap = new Map(
    hbls.map((h) => [h.id, h.shipment_number]),
  );

  // Resolve user names for ETA history and audit log
  const allUserIds = new Set<string>();
  for (const row of etaRows) {
    if (row.changed_by) allUserIds.add(row.changed_by);
  }
  for (const row of auditRows) {
    if (row.changed_by) allUserIds.add(row.changed_by);
  }

  let nameMap: Record<string, string> = {};
  if (allUserIds.size > 0) {
    const { data: accounts } = await client
      .from('accounts')
      .select('id, name')
      .in('id', [...allUserIds]);

    if (accounts) {
      nameMap = Object.fromEntries(accounts.map((a) => [a.id, a.name]));
    }
  }

  // Map results to output types
  const linked_hbls: MblLinkedHbl[] = hbls.map((h) => ({
    id: h.id,
    shipment_number: h.shipment_number,
    po_number: h.po_number,
    status: h.status,
    is_at_risk: h.is_at_risk,
    phase: h.phase,
    eta: h.eta,
  }));

  const linked_containers: MblLinkedContainer[] = containerRows.map((c) => ({
    id: c.id,
    container_number: c.container_number,
    container_type: c.container_type ?? null,
    seal_number: c.seal_number ?? null,
    shipment_id: c.shipment_id,
    shipment_number: hblNumberMap.get(c.shipment_id) ?? null,
    empty_pickup_date: c.empty_pickup_date ?? null,
    container_loading_date: c.container_loading_date ?? null,
    gate_in_date: c.gate_in_date ?? null,
  }));

  const eta_history: EtaHistoryEntry[] = etaRows.map((row) => ({
    id: row.id,
    fieldName: row.field_name ?? '',
    previousValue: row.previous_value ?? null,
    newValue: row.new_value,
    isInitial: row.is_initial ?? false,
    changedByName: row.changed_by ? (nameMap[row.changed_by] ?? null) : null,
    changeSource:
      (row.change_source as 'manual' | 'template' | 'system') ?? 'manual',
    createdAt: row.created_at ?? '',
  }));

  const audit_log: AuditLogEntry[] = auditRows.map((row) => ({
    id: row.id,
    fieldName: row.field_name,
    oldValue: row.old_value ?? null,
    newValue: row.new_value ?? null,
    changedByName: row.changed_by ? (nameMap[row.changed_by] ?? null) : null,
    changeSource:
      (row.change_source as 'manual' | 'template' | 'system') ?? 'manual',
    reason: row.reason ?? null,
    createdAt: row.created_at ?? '',
  }));

  return {
    ...mbl,
    linked_hbls,
    linked_containers,
    eta_history,
    audit_log,
  };
}

/**
 * Fetch full MBL detail by ID. Thin wrapper around getMasterBill for named clarity in server pages.
 */
export async function getMasterBillById(
  mblId: string,
  accountId: string,
): Promise<MasterBillDetail> {
  return getMasterBill(mblId, accountId);
}

/**
 * Fetch all MBLs for an account with nested HBL summaries.
 * No pagination — returns all MBLs (Phase 12 LSP view needs the full list).
 */
export async function getMasterBills(
  accountId: string,
): Promise<MasterBillListItem[]> {
  const client = getSupabaseServerClient();

  // Fetch MBLs and their linked shipments in parallel
  const [mblResult, shipmentsResult] = await Promise.all([
    client
      .from('master_bills')
      .select('*')
      .eq('account_id', accountId)
      .order('last_modified', { ascending: false }),

    client
      .from('shipments')
      .select(
        'id, master_bill_id, shipment_number, po_number, status, is_at_risk, phase, eta',
      )
      .eq('account_id', accountId)
      .not('master_bill_id', 'is', null),
  ]);

  if (mblResult.error) {
    throw new Error(`Failed to fetch master bills: ${mblResult.error.message}`);
  }

  const mbls = mblResult.data ?? [];
  const shipments = shipmentsResult.data ?? [];

  // Group shipments by master_bill_id
  const shipmentsByMbl = new Map<string, MblLinkedHbl[]>();
  for (const s of shipments) {
    if (!s.master_bill_id) continue;
    const list = shipmentsByMbl.get(s.master_bill_id) ?? [];
    list.push({
      id: s.id,
      shipment_number: s.shipment_number,
      po_number: s.po_number,
      status: s.status,
      is_at_risk: s.is_at_risk,
      phase: s.phase,
      eta: s.eta,
    });
    shipmentsByMbl.set(s.master_bill_id, list);
  }

  return mbls.map((mbl) => ({
    id: mbl.id,
    mbl_number: mbl.mbl_number,
    carrier: mbl.carrier,
    vessel: mbl.vessel,
    voyage: mbl.voyage,
    route: mbl.route,
    status: mbl.status,
    etd: mbl.etd,
    eta: mbl.eta,
    ata: mbl.ata,
    atd: mbl.atd,
    last_modified: mbl.last_modified,
    linked_hbls: shipmentsByMbl.get(mbl.id) ?? [],
  }));
}
