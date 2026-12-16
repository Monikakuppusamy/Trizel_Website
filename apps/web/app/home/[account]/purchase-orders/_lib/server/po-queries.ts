import { filterContains } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import type { LinkedShipment, PoAuditLogEntry, PoSearchResult, PoUploadHistoryEntry, PurchaseOrderListItem } from '../po-schemas';
import type { PoListFilters } from '../po-list-params';

// --------------------------------------------------------
// PO list — server-side filtering, sorting and pagination
// --------------------------------------------------------

/**
 * Account-wide status counts for the stat cards. Deliberately NOT filtered:
 * the cards describe the account, the list below them describes the filter.
 */
export interface PoListStats {
  total: number;
  active: number;
  draft: number;
  shipped: number;
}

export interface PoListData {
  purchaseOrders: PurchaseOrderListItem[];
  stats: PoListStats;
  totalCount: number; // rows matching the current filters, before paging
  page: number;
  pageSize: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PoQuery = any;

/**
 * Apply the list filters to a purchase_orders query. Shared by the row query and
 * the filtered-count query so the two can never drift apart.
 */
function applyPoListFilters(query: PoQuery, filters: PoListFilters): PoQuery {
  let q = query;

  if (filters.status.length > 0) q = q.in('status', filters.status);
  if (filters.poType) q = q.eq('po_type', filters.poType);
  if (filters.store) q = q.ilike('store_name', `%${filters.store}%`);
  if (filters.country) q = q.ilike('country', `%${filters.country}%`);
  if (filters.search) q = q.ilike('po_number', `%${filters.search}%`);
  if (filters.dateFrom) q = q.gte('created_at', filters.dateFrom);
  // Inclusive of the whole dateTo day, matching the previous client-side
  // comparison of created_at's UTC date part.
  if (filters.dateTo) q = q.lte('created_at', `${filters.dateTo}T23:59:59.999Z`);

  return q;
}

// Note: purchase_orders types are generated after the migration is applied.
// The `any` cast here is intentional — TypeScript types will be updated post-migration
// via `pnpm supabase:web:typegen`.

/**
 * getPurchaseOrderList — one page of purchase orders plus the account's status
 * counts.
 *
 * Filtering, sorting and paging all happen in Postgres. An unbounded select
 * would be silently truncated at Supabase's 1000-row ceiling, so a large account
 * would quietly lose rows off the end of the list.
 */
export async function getPurchaseOrderList(
  accountId: string,
  filters: PoListFilters,
): Promise<PoListData> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = getSupabaseServerClient() as any;

  const page = Math.max(1, filters.page);
  const pageSize = Math.max(1, filters.pageSize);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const rowsQuery = applyPoListFilters(
    client
      .from('purchase_orders')
      .select(
        'id, po_number, store_name, country, po_type, status, created_at, purchase_order_line_items(id)',
        { count: 'exact' },
      )
      .eq('account_id', accountId),
    filters,
  )
    .order('created_at', { ascending: false })
    // Bulk uploads insert many rows in one transaction and share a created_at to
    // the microsecond. Without a unique tiebreaker those ties order arbitrarily
    // per query, so a row could appear on two pages — or on none.
    .order('id', { ascending: false })
    .range(from, to);

  const countFor = (status?: string) => {
    let q = client
      .from('purchase_orders')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId);
    if (status) q = q.eq('status', status);
    return q;
  };

  const [rowsResult, totalResult, activeResult, draftResult, shippedResult] =
    await Promise.all([
      rowsQuery,
      countFor(),
      countFor('active'),
      countFor('draft'),
      countFor('shipped'),
    ]);

  if (rowsResult.error) throw rowsResult.error;

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    purchaseOrders: (rowsResult.data ?? []).map((po: any) => ({
      id: po.id as string,
      po_number: po.po_number as string,
      store_name: (po.store_name ?? null) as string | null,
      country: (po.country ?? null) as string | null,
      po_type: po.po_type as 'ex_china' | 'local_pick',
      status: po.status as 'draft' | 'active' | 'shipped' | 'closed',
      created_at: po.created_at as string,
      line_item_count: Array.isArray(po.purchase_order_line_items)
        ? (po.purchase_order_line_items as unknown[]).length
        : 0,
    })),
    stats: {
      total: totalResult.count ?? 0,
      active: activeResult.count ?? 0,
      draft: draftResult.count ?? 0,
      shipped: shippedResult.count ?? 0,
    },
    totalCount: rowsResult.count ?? 0,
    page,
    pageSize,
  };
}

export type PoForReview = {
  id: string;
  po_number: string;
  revision: number;            // TRZ-60: system-owned monotonic counter (formerly varchar)
  store_name: string | null;
  store_number: string | null;
  country: string | null;
  currency: string | null;
  po_type: 'ex_china' | 'local_pick';
  status: string;
  raw_file_name: string | null;
};

export type PoLineItemForReview = {
  id: string;
  lovisa_item_no: string | null;
  description: string | null;
  qty: number | null;
  pick_warehouse: string | null;
  price_per_unit: number | null;
  total_price: number | null;
  section: string | null;
  sort_order: number;
};

export async function getPurchaseOrderForReview(
  poId: string,
  accountId: string,
): Promise<{ po: PoForReview; lineItems: PoLineItemForReview[] }> {
  const client = getSupabaseServerClient();

  const [poResult, lineItemsResult] = await Promise.all([
    client
      .from('purchase_orders')
      .select(
        // TRZ-60: SELECT revision_number (system counter); legacy varchar `revision` no longer read.
        'id, po_number, revision_number, store_name, store_number, country, currency, po_type, status, raw_file_name',
      )
      .eq('id', poId)
      .eq('account_id', accountId)
      .single(),
    client
      .from('purchase_order_line_items')
      .select(
        'id, lovisa_item_no, description, qty, pick_warehouse, price_per_unit, total_price, section, sort_order',
      )
      .eq('purchase_order_id', poId)
      .eq('account_id', accountId)
      .order('sort_order', { ascending: true }),
  ]);

  if (poResult.error) throw poResult.error;

  // TRZ-60: rename revision_number → revision in the returned shape so consumers
  // continue to read `po.revision` without churn.
  const raw = poResult.data as {
    id: string;
    po_number: string;
    revision_number: number;
    store_name: string | null;
    store_number: string | null;
    country: string | null;
    currency: string | null;
    po_type: 'ex_china' | 'local_pick';
    status: string;
    raw_file_name: string | null;
  };

  return {
    po: {
      id: raw.id,
      po_number: raw.po_number,
      revision: raw.revision_number,
      store_name: raw.store_name,
      store_number: raw.store_number,
      country: raw.country,
      currency: raw.currency,
      po_type: raw.po_type,
      status: raw.status,
      raw_file_name: raw.raw_file_name,
    },
    lineItems: (lineItemsResult.data ?? []) as PoLineItemForReview[],
  };
}

// --------------------------------------------------------
// Phase 26: PO-Shipment Linkage query functions
// --------------------------------------------------------

/**
 * searchActivePurchaseOrders — autocomplete search for active POs by partial po_number.
 * Returns up to 10 results (D-06).
 *
 * Results used to carry the first supplier from line items (D-07), which cost a
 * second query to purchase_order_line_items on every keystroke-debounced search.
 * Supplier is no longer displayed anywhere in the PO surfaces, so that query is
 * gone — store_name/country still disambiguate similar PO numbers.
 */
export async function searchActivePurchaseOrders(
  accountId: string,
  query: string,
): Promise<PoSearchResult[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = getSupabaseServerClient() as any;

  const { data, error } = await client
    .from('purchase_orders')
    .select('id, po_number, store_name, country')
    .eq('account_id', accountId)
    .eq('status', 'active')
    .ilike('po_number', `%${query}%`)
    .limit(10);

  if (error) throw error;

  if (!data || data.length === 0) return [];

  return (data as Array<{ id: string; po_number: string; store_name: string | null; country: string | null }>).map(
    (po) => ({
      id: po.id,
      po_number: po.po_number,
      store_name: po.store_name ?? null,
      country: po.country ?? null,
    }),
  );
}

/**
 * getLinkedShipments — returns all shipments linked to a given PO.
 * Used on the PO detail page to display the linked shipments panel (D-11).
 */
export async function getLinkedShipments(
  poId: string,
  accountId: string,
): Promise<LinkedShipment[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = getSupabaseServerClient() as any;

  const { data, error } = await client
    .from('po_shipment_links')
    .select('id, shipment_id, shipments!inner(id, shipment_number, status, eta)')
    .eq('purchase_order_id', poId)
    .eq('account_id', accountId);

  if (error) throw error;
  if (!data || data.length === 0) return [];

  // Fetch container counts for each shipment
  const shipmentIds = (data as Array<{ shipment_id: string }>).map((l) => l.shipment_id);
  const { data: containers } = await client
    .from('shipment_containers')
    .select('shipment_id')
    .in('shipment_id', shipmentIds);

  const containerCountMap = new Map<string, number>();
  if (containers) {
    for (const c of containers as Array<{ shipment_id: string }>) {
      containerCountMap.set(c.shipment_id, (containerCountMap.get(c.shipment_id) ?? 0) + 1);
    }
  }

  return (
    data as Array<{
      id: string;
      shipment_id: string;
      shipments: { id: string; shipment_number: string | null; status: string; eta: string | null };
    }>
  ).map((link) => ({
    link_id: link.id,
    shipment_id: link.shipment_id,
    shipment_number: link.shipments.shipment_number ?? null,
    status: link.shipments.status,
    eta: link.shipments.eta ?? null,
    container_count: containerCountMap.get(link.shipment_id) ?? 0,
  }));
}

/**
 * searchShipmentsForLink — search existing shipments to link to a PO retroactively.
 * Marks already-linked shipments so the UI can show them as connected (D-12).
 */
export async function searchShipmentsForLink(
  accountId: string,
  query: string,
  excludePoId: string,
): Promise<
  Array<{
    id: string;
    shipment_number: string | null;
    po_number: string;
    status: string;
    eta: string | null;
    destination_location: string | null;
    already_linked: boolean;
  }>
> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = getSupabaseServerClient() as any;

  const [shipmentsResult, existingLinksResult] = await Promise.all([
    client
      .from('shipments')
      .select('id, shipment_number, po_number, status, eta, destination_location')
      .eq('account_id', accountId)
      .or(`shipment_number.ilike.${filterContains(query)},po_number.ilike.${filterContains(query)}`)
      .limit(10),
    client
      .from('po_shipment_links')
      .select('shipment_id')
      .eq('purchase_order_id', excludePoId)
      .eq('account_id', accountId),
  ]);

  if (shipmentsResult.error) throw shipmentsResult.error;

  const linkedShipmentIds = new Set<string>(
    (existingLinksResult.data ?? []).map(
      (l: { shipment_id: string }) => l.shipment_id,
    ),
  );

  return (
    shipmentsResult.data as Array<{
      id: string;
      shipment_number: string | null;
      po_number: string;
      status: string;
      eta: string | null;
      destination_location: string | null;
    }>
  ).map((s) => ({
    id: s.id,
    shipment_number: s.shipment_number ?? null,
    po_number: s.po_number,
    status: s.status,
    eta: s.eta ?? null,
    destination_location: s.destination_location ?? null,
    already_linked: linkedShipmentIds.has(s.id),
  }));
}

// --------------------------------------------------------
// Phase 27: PO Audit Log query
// --------------------------------------------------------

/**
 * getPoAuditLog — returns audit log entries for a given PO, enriched with
 * user display names fetched from the accounts table.
 * Used on the PO detail page audit trail panel (MGMT-04).
 */
export async function getPoAuditLog(
  poId: string,
  accountId: string,
): Promise<PoAuditLogEntry[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = getSupabaseServerClient() as any;

  const { data, error } = await client
    .from('po_audit_log')
    .select('id, field_name, old_value, new_value, changed_by, change_source, created_at')
    .eq('purchase_order_id', poId)
    .eq('account_id', accountId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  if (!data || data.length === 0) return [];

  // Collect unique user IDs from changed_by (filter nulls for system changes)
  const userIds = [
    ...new Set(
      (data as Array<{ changed_by: string | null }>)
        .map((e) => e.changed_by)
        .filter(Boolean) as string[],
    ),
  ];

  // Fetch user names from accounts table (personal accounts have id = user_id)
  const userMap = new Map<string, { name: string; email: string }>();
  if (userIds.length > 0) {
    const { data: accounts } = await client
      .from('accounts')
      .select('id, name, email')
      .in('id', userIds);

    if (accounts) {
      for (const acc of accounts as Array<{
        id: string;
        name: string;
        email: string;
      }>) {
        userMap.set(acc.id, { name: acc.name, email: acc.email });
      }
    }
  }

  return (
    data as Array<{
      id: string;
      field_name: string;
      old_value: string | null;
      new_value: string | null;
      changed_by: string | null;
      change_source: 'user' | 'system';
      created_at: string;
    }>
  ).map((entry) => ({
    id: entry.id,
    field_name: entry.field_name,
    old_value: entry.old_value,
    new_value: entry.new_value,
    changed_by: entry.changed_by,
    change_source: entry.change_source,
    created_at: entry.created_at,
    changed_by_name: entry.changed_by
      ? (userMap.get(entry.changed_by)?.name ?? null)
      : null,
    changed_by_email: entry.changed_by
      ? (userMap.get(entry.changed_by)?.email ?? null)
      : null,
  }));
}

/**
 * TRZ-61: getPoUploadHistory — returns upload history entries for a given PO,
 * enriched with uploader display names from the accounts table. Mirrors
 * `getPoAuditLog` enrichment pattern. Sorted newest revision first.
 */
export async function getPoUploadHistory(
  poId: string,
  accountId: string,
): Promise<PoUploadHistoryEntry[]> {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('po_upload_history')
    .select(
      'id, revision_number, raw_file_name, new_line_item_count, summary, uploaded_by, uploaded_at',
    )
    .eq('purchase_order_id', poId)
    .eq('account_id', accountId)
    .order('revision_number', { ascending: false });

  if (error) throw error;
  if (!data || data.length === 0) return [];

  // Enrich uploaded_by with display name + email (mirrors getPoAuditLog).
  const userIds = [
    ...new Set(
      data
        .map((e) => e.uploaded_by)
        .filter((v): v is string => Boolean(v)),
    ),
  ];

  const userMap = new Map<string, { name: string; email: string | null }>();
  if (userIds.length > 0) {
    const { data: accounts } = await client
      .from('accounts')
      .select('id, name, email')
      .in('id', userIds);

    if (accounts) {
      for (const acc of accounts) {
        userMap.set(acc.id, { name: acc.name, email: acc.email });
      }
    }
  }

  return data.map((entry) => ({
    id: entry.id,
    revision_number: entry.revision_number,
    raw_file_name: entry.raw_file_name,
    new_line_item_count: entry.new_line_item_count,
    summary: entry.summary,
    uploaded_by: entry.uploaded_by,
    uploaded_at: entry.uploaded_at,
    uploaded_by_name: entry.uploaded_by
      ? (userMap.get(entry.uploaded_by)?.name ?? null)
      : null,
    uploaded_by_email: entry.uploaded_by
      ? (userMap.get(entry.uploaded_by)?.email ?? null)
      : null,
  }));
}
