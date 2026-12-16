'use server';

import { filterContains } from '~/lib/postgrest-filter';
import 'server-only';

import { z } from 'zod';
import * as XLSX from 'xlsx';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { compareNullable, fetchAllRows, fetchAllRowsByIds } from '~/lib/server/fetch-all-rows';
import featureFlagsConfig from '~/config/feature-flags.config';

// ----------------------------------------------------------------
// Schema
// ----------------------------------------------------------------

const ExportShipmentsSchema = z.object({
  accountId: z.string().uuid(),
  format: z.enum(['csv', 'xlsx']),
  tab: z
    .enum(['all', 'at_risk', 'origin', 'in_transit', 'final_mile', 'delayed', 'delivered'])
    .default('all'),
  search: z.string().default(''),
});

// ----------------------------------------------------------------
// Column definitions
// ----------------------------------------------------------------

const EXPORT_COLUMNS = [
  { key: 'po_number', label: 'PO Number' },
  { key: 'shipment_number', label: 'Shipment #' },
  { key: 'mbl_number', label: 'MBL Number' },
  { key: 'container_number', label: 'Container Number' },
  { key: 'status', label: 'Status' },
  { key: 'phase', label: 'Phase' },
  { key: 'destination_location', label: 'Destination' },
  { key: 'origin_location', label: 'Origin' },
  { key: 'order_placement_date', label: 'Order Placement Date' },
  { key: 'booking_date', label: 'Booking Date' },
  { key: 'empty_pickup_date', label: 'Empty Pickup Date' },
  { key: 'container_loading_date', label: 'Container Loading Date' },
  { key: 'gate_in_date', label: 'Gate-In Date' },
  { key: 'etd', label: 'ETD' },
  { key: 'atd', label: 'ATD' },
  { key: 'eta', label: 'ETA' },
  { key: 'ata', label: 'ATA' },
  { key: 'customs_clearance_date', label: 'Customs Clearance Date' },
  { key: 'target_delivery_date', label: 'Target Delivery Date' },
  { key: 'actual_delivery_date', label: 'Actual Delivery Date' },
  { key: 'empty_return_date', label: 'Empty Return Date' },
  { key: 'is_at_risk', label: 'At Risk' },
  { key: 'risk_reason', label: 'Risk Reason' },
  { key: 'notes', label: 'Notes' },
] as const;

type ExportColumnKey = (typeof EXPORT_COLUMNS)[number]['key'];

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

/**
 * Format a nullable date string as YYYY-MM-DD or empty string.
 */
function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  // Dates from Supabase are ISO strings — take the date portion only
  return value.slice(0, 10);
}

/**
 * Escape a CSV field: wrap in double-quotes if it contains commas, quotes, or newlines.
 * Doubles any internal double-quote characters per RFC 4180.
 */
function escapeCsvField(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * TRZ-359 · the most rows one export writes. An export that reaches it is cut, and says so: the action returns
 * `truncated: true` and the export menu tells the user to narrow the filter.
 */
const EXPORT_MAX_ROWS = 50_000;

/**
 * Fetch MBL numbers for a batch of shipments by their master_bill_id values.
 * Returns a Map of master_bill_id -> mbl_number.
 * mbl_number lives on the separate master_bills table, not on shipments —
 * mirrors the pattern used by getShipmentListData in shipment-queries.ts.
 */
async function fetchMblNumbers(
  client: ReturnType<typeof getSupabaseServerClient>,
  shipments: Array<{ master_bill_id: string | null }>,
  accountId: string,
): Promise<Map<string, string>> {
  const mblIds = [
    ...new Set(
      shipments.filter(s => s.master_bill_id).map(s => s.master_bill_id!),
    ),
  ];
  if (mblIds.length === 0) return new Map();
  // TRZ-359: every MBL of the exported rows, in URL-sized chunks and past the 1,000-row cap.
  const { rows: mblData } = await fetchAllRowsByIds<{ id: string; mbl_number: string | null }>(
    mblIds,
    (idChunk) => (client as any).from('master_bills').select('id, mbl_number').eq('account_id', accountId).in('id', idChunk),
    { label: 'shipment-export:mbl-numbers', maxRows: EXPORT_MAX_ROWS },
  );
  return new Map(mblData.filter((m) => m.mbl_number !== null).map((m) => [m.id, m.mbl_number as string]));
}

/**
 * Convert a shipment row into an array of export values (in EXPORT_COLUMNS order).
 */
function rowToValues(row: Record<string, unknown>): string[] {
  return EXPORT_COLUMNS.map(({ key }) => {
    const value = row[key];
    if (value === null || value === undefined) return '';
    if (key === 'is_at_risk') return value ? 'Yes' : 'No';
    // Date fields — format as YYYY-MM-DD
    const dateKeys: ExportColumnKey[] = [
      'order_placement_date',
      'booking_date',
      'empty_pickup_date',
      'container_loading_date',
      'gate_in_date',
      'etd',
      'atd',
      'eta',
      'ata',
      'customs_clearance_date',
      'target_delivery_date',
      'actual_delivery_date',
      'empty_return_date',
    ];
    if (dateKeys.includes(key as ExportColumnKey)) {
      return formatDate(value as string);
    }
    return String(value);
  });
}

/**
 * Build a CSV string from an array of shipment rows.
 * Returns headers-only if rows is empty.
 */
function buildCsv(rows: Record<string, unknown>[]): string {
  const headerRow = EXPORT_COLUMNS.map(c => escapeCsvField(c.label)).join(',');
  if (rows.length === 0) return headerRow;

  const dataRows = rows.map(row =>
    rowToValues(row).map(escapeCsvField).join(','),
  );

  return [headerRow, ...dataRows].join('\n');
}

/**
 * Build a base64 XLSX string from an array of shipment rows.
 * Returns headers-only sheet if rows is empty.
 */
function buildXlsx(rows: Record<string, unknown>[]): string {
  // Build plain row objects keyed by column key
  const jsonRows = rows.map(row => {
    const obj: Record<string, string> = {};
    EXPORT_COLUMNS.forEach(({ key, label: _label }) => {
      const value = row[key];
      if (value === null || value === undefined) {
        obj[key] = '';
      } else if (key === 'is_at_risk') {
        obj[key] = value ? 'Yes' : 'No';
      } else {
        const dateKeys: ExportColumnKey[] = [
          'order_placement_date',
          'booking_date',
          'empty_pickup_date',
          'container_loading_date',
          'gate_in_date',
          'etd',
          'atd',
          'eta',
          'ata',
          'customs_clearance_date',
          'target_delivery_date',
          'actual_delivery_date',
          'empty_return_date',
        ];
        if (dateKeys.includes(key as ExportColumnKey)) {
          obj[key] = formatDate(value as string);
        } else {
          obj[key] = String(value);
        }
      }
    });
    return obj;
  });

  const ws = XLSX.utils.json_to_sheet(jsonRows, {
    header: EXPORT_COLUMNS.map(c => c.key),
    skipHeader: false,
  });

  // Replace key-based headers with human-readable labels in row 1
  XLSX.utils.sheet_add_aoa(ws, [EXPORT_COLUMNS.map(c => c.label)], {
    origin: 'A1',
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Shipments');

  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }) as string;
}

/**
 * Map tab slug to a filename-safe label.
 */
function tabToFilenameLabel(
  tab: 'all' | 'at_risk' | 'origin' | 'in_transit' | 'final_mile' | 'delayed' | 'delivered',
): string {
  const map: Record<typeof tab, string> = {
    all: 'active',
    at_risk: 'at-risk',
    origin: 'origin',
    in_transit: 'in-transit',
    final_mile: 'destination',
    delayed: 'delayed',
    delivered: 'delivered',
  };
  return map[tab];
}

// ----------------------------------------------------------------
// Server action
// ----------------------------------------------------------------

/**
 * exportShipmentsAction — generates a CSV or XLSX file of all shipments
 * matching the current tab and search filters.
 *
 * - Exports ALL matching rows, read a page at a time past PostgREST's 1,000-row cap, up to
 *   EXPORT_MAX_ROWS; beyond that it returns `truncated: true` (TRZ-359).
 * - RLS ensures LSP users only receive shipments assigned to their account.
 * - Returns base64-encoded data (XLSX) or UTF-8 string (CSV) plus
 *   filename and mimeType for client-side Blob download.
 */
export const exportShipmentsAction = enhanceAction(
  async function (data): Promise<{
    data: string;
    filename: string;
    mimeType: string;
    encoding: 'utf-8' | 'base64';
    /** TRZ-359 · rows in the file, and whether the export stopped at EXPORT_MAX_ROWS with more matching. */
    rowCount: number;
    truncated: boolean;
  }> {
    const { accountId, format, tab, search } = data;

    // Fail fast: verify the calling user has access to the account.
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    // Build shipment query — full column set for export. A function, because the export reads the same filtered
    // query a page at a time (TRZ-359, fetchAllRows): one select stopped at PostgREST's 1,000-row cap.
    const buildQuery = () => {
      let query = client
        .from('shipments')
        .select(
          [
            'po_number',
            'shipment_number',
            'master_bill_id',
            'container_number',
            'status',
            'phase',
            'destination_location',
            'origin_location',
            'order_placement_date',
            'booking_date',
            'empty_pickup_date',
            'container_loading_date',
            'gate_in_date',
            'etd',
            'atd',
            'eta',
            'ata',
            'customs_clearance_date',
            'target_delivery_date',
            'actual_delivery_date',
            'empty_return_date',
            'is_at_risk',
            'risk_reason',
            'notes',
            'last_modified',
            'id',
          ].join(', '),
        )
        .eq('account_id', accountId);

      // Config toggle (NEXT_PUBLIC_HIDE_UNMATCHED_PO_SHIPMENTS): keep the export in sync
      // with what the main list shows — see shipment-queries.ts for the primary gate.
      if (featureFlagsConfig.hideUnmatchedPoShipments) {
        query = query.neq('po_link_status', 'unmatched');
      }

      // Tab filter (mirrors getShipmentListData logic)
      if (tab === 'all') {
        // Active Shipments: exclude delivered and completed
        query = query.not('status', 'in', '("delivered","completed")');
      } else if (tab === 'at_risk') {
        // Pure BR-05: approaching ETA deadline, NOT delayed-in-transit
        query = query.eq('is_at_risk', true).not('risk_reason', 'like', 'DELAYED:%');
      } else if (tab === 'delayed') {
        // BR-06: delayed in transit
        query = query.eq('is_at_risk', true).like('risk_reason', 'DELAYED:%');
      } else if (tab === 'delivered') {
        query = query.in('status', ['delivered', 'completed']);
      } else if (tab === 'origin') {
        query = query.eq('phase', 'origin');
      } else if (tab === 'in_transit') {
        query = query.eq('phase', 'in_transit');
      } else if (tab === 'final_mile') {
        query = query.eq('phase', 'final_mile');
      }

      // Search filter (mirrors getShipmentListData logic)
      if (search.trim()) {
        query = query.or(
          `po_number.ilike.${filterContains(search)},shipment_number.ilike.${filterContains(search)},container_number.ilike.${filterContains(search)}`,
        );
      }

      return query;
    };

    // Every matching row, up to EXPORT_MAX_ROWS, then most recently modified first (the order the single select asked
    // the database for). `id` is read for the keyset cursor and is not an export column.
    let read: Awaited<ReturnType<typeof fetchAllRows<{ id: string; last_modified: string | null }>>>;
    try {
      read = await fetchAllRows<{ id: string; last_modified: string | null }>(
        buildQuery as unknown as Parameters<typeof fetchAllRows<{ id: string; last_modified: string | null }>>[0],
        { label: 'shipment-export', maxRows: EXPORT_MAX_ROWS },
      );
    } catch (error) {
      console.error('Error fetching shipments for export:', error);
      throw new Error('Failed to fetch shipments for export');
    }
    read.rows.sort((a, b) => compareNullable(a.last_modified, b.last_modified, false));

    const rawRows = read.rows as unknown as Record<string, unknown>[];

    // mbl_number lives on master_bills, not shipments — fetch and merge in.
    const mblMap = await fetchMblNumbers(
      client as any,
      rawRows as unknown as Array<{ master_bill_id: string | null }>,
      accountId,
    );
    const rows = rawRows.map(row => ({
      ...row,
      mbl_number:
        mblMap.get((row.master_bill_id as string | null) ?? '') ?? null,
    }));

    // Build filename
    const dateStr = new Date().toISOString().slice(0, 10);
    const filterLabel = tabToFilenameLabel(tab);
    const ext = format === 'csv' ? 'csv' : 'xlsx';
    const filename = `trizel-shipments-${filterLabel}-${dateStr}.${ext}`;

    if (format === 'csv') {
      return {
        data: buildCsv(rows),
        filename,
        mimeType: 'text/csv;charset=utf-8;',
        encoding: 'utf-8',
        rowCount: rows.length,
        truncated: read.truncated,
      };
    } else {
      return {
        data: buildXlsx(rows),
        filename,
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        encoding: 'base64',
        rowCount: rows.length,
        truncated: read.truncated,
      };
    }
  },
  {
    auth: true,
    schema: ExportShipmentsSchema,
  },
);
