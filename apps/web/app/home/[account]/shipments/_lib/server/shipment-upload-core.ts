import 'server-only';

import { revalidatePath } from 'next/cache';

import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

// ----------------------------------------------------------------
// Shipment upload core (server-only, NOT 'use server').
//
// The CSV parse + confirm logic lives here so it can be reused by BOTH the
// authenticated UI server actions (./upload-actions.ts) and the unattended
// email-ingestion processor (cron route, admin client, no user session). A
// 'use server' file may only export server actions, so the shared logic cannot
// live there. These functions take an explicit `client` (and `user` for
// confirm) so the caller controls the security context.
// ----------------------------------------------------------------

import { Database } from '~/lib/database.types';

import {
  TEMPLATE_COLUMNS,
  generateBlankTemplateCSV,
  type ShipmentRow,
} from './template-config';
import { recalculateShipmentRisk } from './risk-engine';
import { createShipment } from './shipment-mutations';
import {
  loadLocationLookup,
  resolveLocationFromLookup,
  type ResolvedLocation,
} from './shipment-location';
import { createUploadNotificationService } from './upload-notification.service';

// ----------------------------------------------------------------
// Zod schemas
// ----------------------------------------------------------------

export const DownloadTemplateSchema = z.object({
  accountId: z.string().uuid(),
});

export const ParseUploadSchema = z.object({
  accountId: z.string().uuid(),
  fileContent: z.string(),
  fileName: z.string(),
});

// Phase 42: ConfirmImportSchema accepts both 'update' and 'create' rows.
// 'update' rows carry a shipmentId + a list of changes (existing behaviour).
// 'create' rows carry a null shipmentId, an optional matched purchaseOrderId
// (for eager po_shipment_links upsert), an optional orderPlacementDate (computed
// at parse time via the booking_date → etd → null fallback chain; the null
// sentinel triggers the server-side now()::date fallback per AC-06), and a
// createFields map carrying the full milestone-date / text payload from the
// CSV row (since 'create' rows have no oldValue baseline to diff against).
//
// Phase 44 / POOPT-NOTIFY-01..03 + D-19: schema widened to also accept
// 'no_po' and 'unmatched' rows (the new statuses produced by the parser in
// 44-01/02). Phase 44 only counts these for the aggregated notifier — the
// upsert/insert path for them is OUT OF SCOPE and owned by Phase 45
// (POOPT-PILL-*). The optional `rawPoReference` round-trips the verbatim
// CSV cell text for unmatched rows. Top-level `accountSlug` + `fileName`
// power the notifier link template + email body (44-04 / D-13).
export const ConfirmImportSchema = z.object({
  accountId: z.string().uuid(),
  accountSlug: z.string(),
  fileName: z.string(),
  rows: z.array(
    z.object({
      status: z.enum(['update', 'create', 'no_po', 'unmatched']),
      shipmentId: z.string().uuid().nullable(),
      poNumber: z.string(),
      purchaseOrderId: z.string().uuid().nullable(),
      orderPlacementDate: z.string().nullable(),
      changes: z.array(
        z.object({
          field: z.string(),
          oldValue: z.string().nullable(),
          newValue: z.string(),
        }),
      ),
      createFields: z.record(z.string().nullable()).optional(),
      rawPoReference: z.string().nullable().optional(),
      // ST-019: HBL + container carried on every row so the confirm step can
      // group rows by shipment (HBL) and write containers to shipment_containers.
      shipmentNumber: z.string().nullable().optional(),
      containerNumber: z.string().nullable().optional(),
    }),
  ),
});




// ----------------------------------------------------------------
// Shared types (returned to client)
// ----------------------------------------------------------------

export interface ParsedChange {
  field: string;
  label: string;
  oldValue: string | null;
  newValue: string;
  isEtaEtd: boolean;
}

export interface ParsedRow {
  rowNumber: number;
  poNumber: string;
  shipmentId: string | null;
  // Phase 44 D-02/D-03: 'no_po' (blank PO field) and 'unmatched' (PO non-blank but
  // not present in purchase_orders) are additive top-level statuses. Never 'error'
  // for the blank-PO case; never silently dropped.
  status: 'update' | 'create' | 'skip' | 'error' | 'no_po' | 'unmatched';
  errorReason?: string;
  changes: ParsedChange[];
  warnings: string[];
  // Phase 42: matched PO id from batched lookup (only set for 'create' rows; null otherwise or when no match)
  purchaseOrderId: string | null;
  // Phase 42: computed for 'create' rows via fallback chain; carried into confirm step
  orderPlacementDate?: string | null;
  // Phase 42: full row field values for 'create' rows so confirm step can apply them
  createFields?: Record<string, string | null>;
  // Phase 44 D-03: verbatim CSV value (pre-trim/pre-normalize). null for 'no_po' rows;
  // populated with the original cell text for 'unmatched' rows (44-02). undefined otherwise.
  rawPoReference?: string | null;
  // ST-019: the row's HBL (shipment_number) and container_number, captured for
  // every row so confirm can group by shipment and write shipment_containers.
  shipmentNumber?: string | null;
  containerNumber?: string | null;
  // §4 grouping: the containers already on the matched shipment (from
  // shipment_containers), so the grouped preview can flag which CSV containers
  // are new. Empty for 'create' rows (no existing shipment). Parse→client only —
  // NOT round-tripped to confirm (absent from ConfirmImportSchema).
  existingContainers?: string[];
}

export interface ParseResult {
  success: true;
  fileName: string;
  totalRows: number;
  rows: ParsedRow[];
  // Phase 44 D-04: extend (do NOT rename) existing counters with unmatchedCount and
  // noPoCount. unmatchedCount is initialized to 0 in this plan; populated in 44-02.
  summary: {
    updateCount: number; // renamed from importCount per D-09
    createCount: number; // new per D-09
    skipCount: number;
    errorCount: number;
    unmatchedCount: number; // Phase 44 D-04 — populated in 44-02
    noPoCount: number; // Phase 44 D-04 — populated in this plan
  };
}

export interface ParseError {
  success: false;
  error: string;
  expected?: string[];
  actual?: string[];
}

// ----------------------------------------------------------------
// Utilities
// ----------------------------------------------------------------

/**
 * Parse a single CSV line handling quoted fields with embedded commas.
 */
export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Normalize a date string to YYYY-MM-DD format.
 * Returns null if the value is empty.
 * Returns the normalized string or throws if invalid.
 */
function normalizeDateValue(raw: string): { value: string | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null };

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(trimmed + 'T00:00:00');
    if (isNaN(d.getTime())) return { value: null, error: 'Invalid date format' };
    return { value: trimmed };
  }

  // DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    const iso = `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
    const date = new Date(iso + 'T00:00:00');
    if (isNaN(date.getTime())) return { value: null, error: 'Invalid date format' };
    return { value: iso };
  }

  // MM/DD/YYYY
  const mdyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdyMatch) {
    const [, m, d, y] = mdyMatch;
    const iso = `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
    const date = new Date(iso + 'T00:00:00');
    if (isNaN(date.getTime())) return { value: null, error: 'Invalid date format' };
    return { value: iso };
  }

  return { value: null, error: 'Invalid date format. Use YYYY-MM-DD' };
}

/** Fields in chronological order for BR-15 check */
const CHRONOLOGICAL_ORDER = [
  'booking_date',
  'empty_pickup_date',
  'container_loading_date',
  'gate_in_date',
  'etd',
  'atd',
  'eta',
  'ata',
  'customs_clearance_date',
  'actual_delivery_date',
  'empty_return_date',
];

function checkChronologicalOrder(
  fieldValues: Record<string, string | null>,
): string | null {
  const dates: { field: string; date: Date }[] = [];

  for (const field of CHRONOLOGICAL_ORDER) {
    const val = fieldValues[field];
    if (val) {
      const d = new Date(val + 'T00:00:00');
      if (!isNaN(d.getTime())) {
        dates.push({ field, date: d });
      }
    }
  }

  for (let i = 1; i < dates.length; i++) {
    const prev = dates[i - 1]!;
    const curr = dates[i]!;
    if (curr.date < prev.date) {
      return 'Milestone dates may be out of chronological order';
    }
  }

  return null;
}

/**
 * Auto-calculate phase and status based on milestone fields.
 */
function calculatePhaseAndStatus(
  shipment: ShipmentRow,
  overrides: Record<string, string | null>,
): { phase: string; status: string } {
  const get = (field: string) =>
    overrides[field] !== undefined ? overrides[field] : shipment[field as keyof ShipmentRow];

  const phase = get('ata')
    ? 'final_mile'
    : get('atd')
      ? 'in_transit'
      : 'origin';

  let status = 'created';
  if (get('empty_return_date')) status = 'completed';
  else if (get('actual_delivery_date')) status = 'delivered';
  else if (get('customs_clearance_date')) status = 'customs';
  else if (get('ata')) status = 'arrived';
  else if (get('atd')) status = 'in_transit';
  else if (get('booking_date')) status = 'booked';

  return { phase, status };
}

/**
 * Phase 42: Normalize a PO number for shipment↔PO matching.
 * Mirrors `kit.normalize_po_number(text)` from schema 78 (returns UPPER(TRIM(x))).
 * MUST stay in lockstep with the SQL helper — drift is a defect.
 */
function normalizePoNumber(value: string): string {
  return value.trim().toUpperCase();
}

// ----------------------------------------------------------------
// downloadTemplate
// ----------------------------------------------------------------

export async function downloadTemplate(
  client: SupabaseClient<Database>,
  accountId: string,
): Promise<{ csv: string }> {
  // Fail-fast account access check
  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id')
    .eq('id', accountId)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found or access denied');
  }

  const csv = generateBlankTemplateCSV();

  return { csv };
}

// ----------------------------------------------------------------
// parseShipmentTemplate
// ----------------------------------------------------------------

export async function parseShipmentTemplate(
  client: SupabaseClient<Database>,
  data: z.infer<typeof ParseUploadSchema>,
): Promise<ParseResult | ParseError> {
    const { accountId, fileContent, fileName } = data;

    // Fail-fast account access check
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    // Split into lines, filter empty
    const lines = fileContent.split(/\r?\n/).filter((l) => l.trim() !== '');

    if (lines.length === 0) {
      return { success: false, error: 'File is empty' };
    }

    // Parse headers
    const headerLine = lines[0]!;
    const actualHeaders = parseCsvLine(headerLine).map((h) => h.toLowerCase().trim());
    const expectedHeaders = TEMPLATE_COLUMNS.map((col) => col.label.toLowerCase());

    // BR-07: Validate headers
    const headersMatch =
      actualHeaders.length === expectedHeaders.length &&
      expectedHeaders.every((exp, i) => actualHeaders[i] === exp);

    if (!headersMatch) {
      return {
        success: false,
        error: 'invalid_headers',
        expected: TEMPLATE_COLUMNS.map((col) => col.label),
        actual: parseCsvLine(headerLine).map((h) => h.trim()),
      };
    }

    // Build column index map
    const colIndex: Record<string, number> = {};
    TEMPLATE_COLUMNS.forEach((col, i) => {
      colIndex[col.key] = i;
    });

    const dataLines = lines.slice(1);
    const rows: ParsedRow[] = [];
    let updateCount = 0;
    let createCount = 0;
    let skipCount = 0;
    let errorCount = 0;
    let unmatchedCount = 0;
    // PO is mandatory on upload, so a blank PO is an error (counted in
    // errorCount), never 'no_po' — this stays 0 but is kept in the summary
    // shape for backward compatibility with the client/notifier.
    const noPoCount = 0;

    // Phase 44 / D-06 / D-07 / POOPT-PARSE-04: collect each row's CSV
    // shipment_number cell (trimmed) keyed by rowNumber. Used by the post-loop
    // batched (account_id, shipment_number) lookup that stamps shipmentId back
    // on no_po + unmatched rows so the confirm step can branch insert-vs-update.
    // Carried as an out-of-band Map (NOT on ParsedRow) to avoid leaking a
    // transient field into the confirm-action Zod schema / Phase 45 UI.
    const shipmentNumberByRow = new Map<number, string>();
    // ST-019: capture each row's container_number cell, keyed by rowNumber, so
    // the post-loop pass can stamp it onto the ParsedRow for the confirm step.
    const containerNumberByRow = new Map<number, string>();

    for (let i = 0; i < dataLines.length; i++) {
      const line = dataLines[i]!;
      const rowNumber = i + 2; // 1-indexed, +1 for header row
      const fields = parseCsvLine(line);

      // Phase 44 D-02/D-03: capture the verbatim CSV value BEFORE trim so an
      // unmatched row in 44-02 can round-trip its original casing/whitespace.
      const rawPoCell = fields[colIndex['po_number'] ?? 0] ?? '';
      const poNumber = rawPoCell.trim();

      // Phase 44 / D-06 / D-07: capture the row's shipment_number cell for the
      // post-loop dedup walk. parseCsvLine already trims per-cell.
      const shipmentNumberCell = (
        fields[colIndex['shipment_number'] ?? -1] ?? ''
      ).trim();
      shipmentNumberByRow.set(rowNumber, shipmentNumberCell);

      // ST-019: capture the row's container_number cell for the post-loop pass.
      const containerNumberCell = (
        fields[colIndex['container_number'] ?? -1] ?? ''
      ).trim();
      containerNumberByRow.set(rowNumber, containerNumberCell);

      // ST-019: HBL (shipment_number) is required — it's the key we group rows
      // by so one shipment can hold many containers. A blank HBL is a hard error
      // (previously such rows silently became one shipment per row).
      if (!shipmentNumberCell) {
        rows.push({
          rowNumber,
          poNumber,
          shipmentId: null,
          status: 'error',
          errorReason: 'Shipment Number (HBL) is required',
          changes: [],
          warnings: [],
          purchaseOrderId: null,
          rawPoReference: rawPoCell,
        });
        errorCount++;
        continue;
      }

      if (!poNumber) {
        // PO Number is required on upload (product decision): a blank/whitespace
        // PO is a hard error, same as a blank HBL — it is NOT imported. (This
        // supersedes the earlier Phase 44 'no_po' classification, which only
        // applied while PO was optional. A PO that IS present but not on file
        // still imports as 'unmatched' below.)
        rows.push({
          rowNumber,
          poNumber: '',
          shipmentId: null,
          status: 'error',
          errorReason: 'PO Number is required',
          rawPoReference: null,
          changes: [],
          warnings: [],
          purchaseOrderId: null,
        });
        errorCount++;
        continue;
      }

      // ST-019: Look up the shipment by HBL (shipment_number) + account_id —
      // the HBL identifies the shipment. (Previously matched by po_number, which
      // is many-to-many with shipments and caused duplicate shipments + the
      // "Ambiguous PO" error on re-upload.) >1 match means legacy duplicate data.
      const { data: shipmentMatches, error: shipmentError } = await client
        .from('shipments')
        .select('*')
        .eq('shipment_number', shipmentNumberCell)
        .eq('account_id', accountId);

      if (shipmentError) {
        rows.push({
          rowNumber,
          poNumber,
          shipmentId: null,
          status: 'error',
          errorReason: 'Database error looking up shipment',
          changes: [],
          warnings: [],
          purchaseOrderId: null,
          rawPoReference: rawPoCell,
        });
        errorCount++;
        continue;
      }

      const matchCount = shipmentMatches?.length ?? 0;

      if (matchCount > 1) {
        // ST-019: >1 shipment with the same HBL = legacy duplicate data created
        // before HBL grouping. New uploads never produce this; surfaced so the
        // user knows the old duplicates need cleanup before they can be updated.
        rows.push({
          rowNumber,
          poNumber,
          shipmentId: null,
          status: 'error',
          errorReason: `Duplicate shipments — ${matchCount} shipments share HBL "${shipmentNumberCell}". Please contact support to merge them.`,
          changes: [],
          warnings: [],
          purchaseOrderId: null,
          rawPoReference: rawPoCell,
        });
        errorCount++;
        continue;
      }

      if (matchCount === 0) {
        // SHIP-01 / SHIP-03 / AC-01 / AC-04..06: New 'create' branch.
        const createFields: Record<string, string | null> = {};
        const warnings: string[] = [];

        for (const col of TEMPLATE_COLUMNS) {
          if (col.key === 'po_number') continue;
          const rawValue = fields[colIndex[col.key] ?? -1]?.trim() ?? '';

          if (col.type === 'date') {
            const { value: normalizedDate, error: dateError } = normalizeDateValue(rawValue);
            if (rawValue && dateError) {
              warnings.push(`${col.label}: ${dateError}`);
              continue;
            }
            createFields[col.key] = normalizedDate;
          } else {
            createFields[col.key] = rawValue || null;
          }
        }

        // SHIP-03 / AC-04..06: order_placement_date fallback chain.
        // booking_date → etd → null sentinel (filled at confirm time with today's
        // ISO date — server-side `now()::date` per AC-06).
        const orderPlacementDate =
          createFields['booking_date'] ?? createFields['etd'] ?? null;

        // BR-15 chronological warning still applies to 'create' rows
        const chronoWarning = checkChronologicalOrder(createFields);
        if (chronoWarning) warnings.push(chronoWarning);

        rows.push({
          rowNumber,
          poNumber,
          shipmentId: null,
          status: 'create',
          changes: [],
          warnings,
          purchaseOrderId: null, // filled by batched lookup at end of parse loop
          orderPlacementDate,
          createFields,
          rawPoReference: rawPoCell,
        });
        createCount++;
        continue;
      }

      // matchCount === 1: existing update path.
      const shipment = shipmentMatches![0]!;

      // Compare each column
      const changes: ParsedChange[] = [];
      const warnings: string[] = [];
      const fieldValues: Record<string, string | null> = {};

      for (const col of TEMPLATE_COLUMNS) {
        if (col.key === 'po_number') continue;
        // §4: container_number is a collection (shipment_containers), not a
        // single changing field. Never diff it (it would show a false
        // "container changed" and flip shipments.container_number to the last
        // row's value). New containers are surfaced separately and written via
        // insertShipmentContainerIfAbsent at confirm time.
        if (col.key === 'container_number') continue;

        const rawValue = fields[colIndex[col.key] ?? -1]?.trim() ?? '';

        if (col.type === 'date') {
          const { value: normalizedDate, error: dateError } = normalizeDateValue(rawValue);

          if (rawValue && dateError) {
            warnings.push(`${col.label}: ${dateError}`);
            continue;
          }

          fieldValues[col.key] = normalizedDate;

          const currentValue = shipment[col.key as keyof ShipmentRow];
          const currentStr =
            currentValue !== null && currentValue !== undefined
              ? String(currentValue).slice(0, 10)
              : null;

          if (normalizedDate !== null && normalizedDate !== currentStr) {
            changes.push({
              field: col.key,
              label: col.label,
              oldValue: currentStr,
              newValue: normalizedDate,
              isEtaEtd: col.key === 'etd' || col.key === 'eta',
            });
          }
        } else {
          // Text field (shipment_number, container_number)
          fieldValues[col.key] = rawValue || null;

          const currentValue = shipment[col.key as keyof ShipmentRow];
          const currentStr =
            currentValue !== null && currentValue !== undefined ? String(currentValue) : null;

          if (rawValue && rawValue !== currentStr) {
            changes.push({
              field: col.key,
              label: col.label,
              oldValue: currentStr,
              newValue: rawValue,
              isEtaEtd: false,
            });
          }
        }
      }

      // BR-15: Check chronological order warning
      const chronoWarning = checkChronologicalOrder({
        ...fieldValues,
        // Also include current values for fields not in CSV
        booking_date:
          fieldValues['booking_date'] !== undefined
            ? fieldValues['booking_date']
            : (shipment.booking_date ?? null),
        empty_pickup_date:
          fieldValues['empty_pickup_date'] !== undefined
            ? fieldValues['empty_pickup_date']
            : (shipment.empty_pickup_date ?? null),
        container_loading_date:
          fieldValues['container_loading_date'] !== undefined
            ? fieldValues['container_loading_date']
            : (shipment.container_loading_date ?? null),
        gate_in_date:
          fieldValues['gate_in_date'] !== undefined
            ? fieldValues['gate_in_date']
            : (shipment.gate_in_date ?? null),
        etd:
          fieldValues['etd'] !== undefined ? fieldValues['etd'] : (shipment.etd ?? null),
        atd:
          fieldValues['atd'] !== undefined ? fieldValues['atd'] : (shipment.atd ?? null),
        eta:
          fieldValues['eta'] !== undefined ? fieldValues['eta'] : (shipment.eta ?? null),
        ata:
          fieldValues['ata'] !== undefined ? fieldValues['ata'] : (shipment.ata ?? null),
        customs_clearance_date:
          fieldValues['customs_clearance_date'] !== undefined
            ? fieldValues['customs_clearance_date']
            : (shipment.customs_clearance_date ?? null),
        actual_delivery_date:
          fieldValues['actual_delivery_date'] !== undefined
            ? fieldValues['actual_delivery_date']
            : (shipment.actual_delivery_date ?? null),
        empty_return_date:
          fieldValues['empty_return_date'] !== undefined
            ? fieldValues['empty_return_date']
            : (shipment.empty_return_date ?? null),
      });

      if (chronoWarning) warnings.push(chronoWarning);

      if (changes.length === 0) {
        rows.push({
          rowNumber,
          poNumber,
          shipmentId: shipment.id,
          status: 'skip',
          changes: [],
          warnings,
          purchaseOrderId: null,
          rawPoReference: rawPoCell,
        });
        skipCount++;
      } else {
        rows.push({
          rowNumber,
          poNumber,
          shipmentId: shipment.id,
          status: 'update', // renamed from 'import' per D-10
          changes,
          warnings,
          purchaseOrderId: null,
          rawPoReference: rawPoCell,
        });
        updateCount++;
      }
    }

    // Phase 42 / D-01 / D-02 / SHIP-04: Batched purchase_orders lookup.
    // Collect po_numbers of every 'create' row, run ONE account-scoped query,
    // stamp matched id back on each row. Additive — does NOT refactor the
    // existing per-row shipment lookup. One extra query per upload regardless
    // of row count. purchase_orders.po_number is unique per account so at-most-
    // one match per row is guaranteed.
    const createRowPoNumbers = rows
      .filter((r) => r.status === 'create')
      .map((r) => r.poNumber);

    if (createRowPoNumbers.length > 0) {
      const { data: matchedPos, error: poLookupError } = await client
        .from('purchase_orders')
        .select('id, account_id, po_number')
        .eq('account_id', accountId)
        .in('po_number', createRowPoNumbers);

      if (!poLookupError && matchedPos) {
        // Build normalized lookup map: UPPER(TRIM(po_number)) -> po_id.
        // Same rule as kit.normalize_po_number(text) in schema 78 — keep in lockstep!
        const poMap = new Map<string, string>();
        for (const po of matchedPos) {
          poMap.set(normalizePoNumber(po.po_number), po.id);
        }

        for (const row of rows) {
          if (row.status === 'create') {
            row.purchaseOrderId = poMap.get(normalizePoNumber(row.poNumber)) ?? null;
          }
        }

        // Phase 44 D-01 / POOPT-PARSE-03: Second walk reclassifies orphaned 'create'
        // rows (PO non-blank but absent from purchase_orders) as 'unmatched'.
        // rawPoReference was stamped earlier inside the loop and is preserved.
        // Only runs when the lookup succeeded; on poLookupError the rows stay
        // 'create' per the existing graceful-degrade contract.
        for (const row of rows) {
          if (row.status === 'create' && row.purchaseOrderId === null) {
            row.status = 'unmatched';
            createCount--;
            unmatchedCount++;
          }
        }
      }
      // If poLookupError: leave purchaseOrderId=null on all rows. Graceful
      // degrade — the deferred trigger from Plan 01 catches the link later
      // when the PO is inserted/its po_number is corrected.
    }

    // Phase 44 / D-06 / D-07 / POOPT-PARSE-04: batched shipment_number dedup
    // for no_po + unmatched rows. ONE additional account-scoped query per
    // upload, only when such rows exist with a non-blank shipment_number.
    // Stamps shipmentId back on matched rows; top-level status is preserved
    // (D-08) — an LSP user with a known shipment_number but blank/unmatched
    // PO still surfaces in the no_po / unmatched bucket; only the
    // insert-vs-update path changes downstream.
    const dedupCandidates = rows
      .filter((r) => r.status === 'no_po' || r.status === 'unmatched')
      .map((r) => ({
        row: r,
        shipmentNumber: shipmentNumberByRow.get(r.rowNumber) ?? '',
      }))
      .filter((c) => c.shipmentNumber.length > 0);

    if (dedupCandidates.length > 0) {
      const numbers = [...new Set(dedupCandidates.map((c) => c.shipmentNumber))];
      const { data: shipMatches, error: shipDedupError } = await client
        .from('shipments')
        .select('id, account_id, shipment_number')
        .eq('account_id', accountId)
        .in('shipment_number', numbers);

      if (shipDedupError) {
        const logger = await getLogger();
        logger.warn(
          {
            name: 'shipments.upload.parse.dedup',
            accountId,
            error: shipDedupError,
          },
          'no_po/unmatched shipment_number dedup lookup failed — treating all as create',
        );
      } else if (shipMatches) {
        const shipMap = new Map<string, string>();
        for (const s of shipMatches as Array<{
          id: string;
          shipment_number: string | null;
        }>) {
          if (s.shipment_number) {
            shipMap.set(s.shipment_number, s.id);
          }
        }
        for (const c of dedupCandidates) {
          const matchedId = shipMap.get(c.shipmentNumber);
          if (matchedId) {
            c.row.shipmentId = matchedId;
          }
        }
      }
    }

    // ST-019: stamp the captured HBL + container onto every row so the confirm
    // step can group rows by shipment (HBL) and write each container into
    // shipment_containers, regardless of the row's PO-match status.
    for (const row of rows) {
      row.shipmentNumber = shipmentNumberByRow.get(row.rowNumber) ?? null;
      row.containerNumber = containerNumberByRow.get(row.rowNumber) ?? null;
      row.existingContainers = [];
    }

    // §4: load the containers already on every matched shipment so the grouped
    // preview can flag which CSV containers are new ("CONT-B (new)"). One
    // batched query over all distinct matched shipment ids. Matched rows are
    // any row that resolved to an existing shipment — 'update'/'skip' (HBL
    // lookup) plus 'no_po'/'unmatched' rows the dedup walk stamped.
    const matchedShipmentIds = [
      ...new Set(
        rows
          .map((r) => r.shipmentId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    if (matchedShipmentIds.length > 0) {
      const { data: existingContainers, error: containersError } = await client
        .from('shipment_containers')
        .select('shipment_id, container_number')
        .eq('account_id', accountId)
        .in('shipment_id', matchedShipmentIds);

      if (containersError) {
        const logger = await getLogger();
        logger.warn(
          {
            name: 'shipments.upload.parse.containers',
            accountId,
            error: containersError,
          },
          'existing shipment_containers lookup failed — preview will treat all containers as new',
        );
      } else if (existingContainers) {
        const containersByShipment = new Map<string, string[]>();
        for (const c of existingContainers) {
          if (!c.container_number) continue;
          const list = containersByShipment.get(c.shipment_id) ?? [];
          list.push(c.container_number);
          containersByShipment.set(c.shipment_id, list);
        }
        for (const row of rows) {
          if (row.shipmentId) {
            row.existingContainers = containersByShipment.get(row.shipmentId) ?? [];
          }
        }
      }
    }

    // §4: keep container-only rows importable. With container_number no longer
    // diffed (above), a row that adds a brand-new container to an existing
    // shipment but changes no milestone would classify as 'skip' and be dropped
    // by the client filter — silently losing the container. Promote such rows
    // to 'update' (empty milestone diff) so confirm's update branch runs
    // insertShipmentContainerIfAbsent for the new container.
    for (const row of rows) {
      if (row.status !== 'skip') continue;
      const container = row.containerNumber?.trim();
      if (!container) continue;
      if ((row.existingContainers ?? []).includes(container)) continue;
      row.status = 'update';
      skipCount--;
      updateCount++;
    }

    return {
      success: true,
      fileName,
      totalRows: dataLines.length,
      rows,
      summary: {
        updateCount,
        createCount,
        skipCount,
        errorCount,
        unmatchedCount,
        noPoCount,
      },
    };
}

// ----------------------------------------------------------------
// MBL/MAWB linking helper
// ----------------------------------------------------------------

/**
 * Find an existing master bill by (account_id, mbl_number) or create one, and
 * return its id. The template's "MBL/MAWB" column maps here: shipments link to
 * their master bill via shipments.master_bill_id (there is no mbl column on
 * shipments). Returns null for a blank/whitespace value.
 *
 * RLS: master_bills select/insert are gated by can_manage_shipments(account_id),
 * which the uploading user already satisfies for shipment writes.
 *
 * Best-effort by design: any failure resolves to null (logged) so a master-bill
 * problem degrades to "shipment created/updated, just not MBL-linked" rather
 * than aborting the whole import.
 */
async function findOrCreateMasterBillId(
  client: SupabaseClient<Database>,
  accountId: string,
  mblNumber: string | null | undefined,
  userId: string,
  logger: Awaited<ReturnType<typeof getLogger>>,
): Promise<string | null> {
  const trimmed = mblNumber?.trim();
  if (!trimmed) return null;

  const ctx = { name: 'shipments.upload.mbl', accountId, mblNumber: trimmed };

  try {
    const { data: existing, error: selectError } = await client
      .from('master_bills')
      .select('id')
      .eq('account_id', accountId)
      .eq('mbl_number', trimmed)
      .maybeSingle();

    if (selectError) {
      logger.warn({ ...ctx, error: selectError }, 'master_bills lookup failed');
    }
    if (existing?.id) return existing.id;

    const { data: created, error: insertError } = await client
      .from('master_bills')
      .insert({
        account_id: accountId,
        mbl_number: trimmed,
        created_by: userId,
        updated_by: userId,
      })
      .select('id')
      .single();

    if (!insertError && created?.id) return created.id;

    // A concurrent insert may have won the (account_id, mbl_number) unique index;
    // re-select so the link still succeeds.
    const { data: retry } = await client
      .from('master_bills')
      .select('id')
      .eq('account_id', accountId)
      .eq('mbl_number', trimmed)
      .maybeSingle();

    if (!retry?.id) {
      logger.warn(
        { ...ctx, error: insertError },
        'Could not find or create master bill — shipment will not be MBL-linked',
      );
    }
    return retry?.id ?? null;
  } catch (error) {
    logger.error({ ...ctx, error }, 'Unexpected error resolving master bill');
    return null;
  }
}

/**
 * ST-019: Insert a container into shipment_containers for a shipment, unless an
 * identical (shipment_id, container_number) row already exists. Best-effort —
 * a failure is logged but does not abort the import (the shipment is already
 * persisted). No-op for a blank container value.
 */
async function insertShipmentContainerIfAbsent(
  client: SupabaseClient<Database>,
  accountId: string,
  shipmentId: string,
  containerNumber: string | null | undefined,
  logger: Awaited<ReturnType<typeof getLogger>>,
): Promise<void> {
  const trimmed = containerNumber?.trim();
  if (!trimmed) return;

  const ctx = {
    name: 'shipments.upload.container',
    accountId,
    shipmentId,
    containerNumber: trimmed,
  };

  try {
    const { data: existing } = await client
      .from('shipment_containers')
      .select('id')
      .eq('shipment_id', shipmentId)
      .eq('container_number', trimmed)
      .maybeSingle();

    if (existing?.id) return;

    const { error } = await client.from('shipment_containers').insert({
      account_id: accountId,
      shipment_id: shipmentId,
      container_number: trimmed,
    });

    if (error) {
      logger.warn({ ...ctx, error }, 'Failed to insert shipment container');
    }
  } catch (error) {
    logger.error({ ...ctx, error }, 'Unexpected error inserting shipment container');
  }
}

/**
 * "Assigned To": set a shipment's vendor_relationship_id from the LSP that has
 * **accepted** one of its linked POs (po_lsp_assignments.status = 'accepted').
 *
 * Rules (confirmed):
 *  - only 'accepted' assignments count ('pending'/'declined' ignored);
 *  - only fill when the shipment is currently Unassigned (never overwrite a
 *    manual share);
 *  - if the shipment's POs resolve to more than one distinct LSP, leave it
 *    Unassigned rather than guess.
 *
 * Best-effort: any failure logs a warning and leaves the shipment Unassigned.
 */
async function applyAssignedLspFromPos(
  client: SupabaseClient<Database>,
  accountId: string,
  shipmentId: string,
  logger: Awaited<ReturnType<typeof getLogger>>,
): Promise<void> {
  const ctx = { name: 'shipments.upload.assign', accountId, shipmentId };
  try {
    // Only fill when currently Unassigned.
    const { data: ship } = await client
      .from('shipments')
      .select('vendor_relationship_id')
      .eq('id', shipmentId)
      .eq('account_id', accountId)
      .maybeSingle();
    if (!ship || ship.vendor_relationship_id) return;

    // POs linked to this shipment.
    const { data: links } = await client
      .from('po_shipment_links')
      .select('purchase_order_id')
      .eq('shipment_id', shipmentId)
      .eq('account_id', accountId);
    const poIds = (links ?? []).map((l) => l.purchase_order_id);
    if (poIds.length === 0) return;

    // Distinct LSPs that have ACCEPTED any of those POs.
    const { data: assignments } = await client
      .from('po_lsp_assignments')
      .select('vendor_relationship_id')
      .in('purchase_order_id', poIds)
      .eq('status', 'accepted');

    const vrIds = new Set(
      (assignments ?? [])
        .map((a) => a.vendor_relationship_id)
        .filter((v): v is string => Boolean(v)),
    );
    // None, or a conflict across POs -> leave Unassigned.
    if (vrIds.size !== 1) return;

    const [vendorRelationshipId] = [...vrIds];
    const { error } = await client
      .from('shipments')
      .update({ vendor_relationship_id: vendorRelationshipId })
      .eq('id', shipmentId)
      .eq('account_id', accountId);
    if (error) {
      logger.warn({ ...ctx, error }, 'Failed to set Assigned To from PO assignment');
    }
  } catch (error) {
    logger.warn({ ...ctx, error }, 'Unexpected error setting Assigned To from PO assignment');
  }
}

/**
 * Resolve a template's free-text Origin/Destination port value to a canonical
 * code + name via the in-memory locations lookup, mutating the field map in
 * place: sets the code column and normalises the name on a match; leaves the
 * raw name (no code) when unmatched. No-op when the name field is absent/blank.
 */
function applyResolvedPort(
  fields: Record<string, string | null>,
  nameKey: string,
  codeKey: string,
  lookup: Map<string, ResolvedLocation>,
): void {
  const value = fields[nameKey];
  if (!value) return;
  const resolved = resolveLocationFromLookup(lookup, value);
  if (resolved) {
    fields[nameKey] = resolved.name;
    fields[codeKey] = resolved.code;
  }
}

// ----------------------------------------------------------------
// confirmTemplateImport
// ----------------------------------------------------------------

export async function confirmShipmentImport(
  client: SupabaseClient<Database>,
  user: { id: string },
  data: z.infer<typeof ConfirmImportSchema>,
): Promise<{
    success: boolean;
    importRef: string;
    /** Count of shipment ROWS updated (not milestone fields). Phase 42 UAT round 2 fix. */
    updatedCount: number;
    /** Count of shipment ROWS created. */
    createdCount: number;
    shipmentIds: string[];
  }> {
    const { accountId, accountSlug, fileName, rows } = data;

    const logger = await getLogger();
    const ctx = { name: 'shipments.upload.confirm', accountId, userId: user.id };

    // Fail-fast account access check
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    // Load the PORT/AIRPORT lookup once to resolve free-text origin/destination
    // values to canonical {code, name} during create/update.
    const locationLookup = await loadLocationLookup(client);

    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
    const todayIso = today.toISOString().slice(0, 10);

    // Count existing template imports for today to generate sequence
    const todayStart = today.toISOString().slice(0, 10) + 'T00:00:00.000Z';
    const todayEnd = today.toISOString().slice(0, 10) + 'T23:59:59.999Z';

    const { count: todayCount } = await client
      .from('shipment_audit_log')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .eq('change_source', 'template')
      .gte('created_at', todayStart)
      .lte('created_at', todayEnd);

    const seq = (todayCount ?? 0) + 1;
    const importRef = `IMP-${dateStr}-${String(seq).padStart(3, '0')}`;

    let totalUpdatedCount = 0;
    let totalCreatedCount = 0;
    const updatedShipmentIds: string[] = [];

    // ST-019: within a single upload, multiple rows can share an HBL (same
    // shipment, different containers). Parse classifies each row independently,
    // so several same-HBL rows arrive as separate 'create' rows. This cache
    // collapses them: the first row for an HBL creates/locates the shipment;
    // subsequent rows reuse that shipment id (adding only their container + PO
    // link) instead of creating a duplicate shipment.
    const hblToShipmentId = new Map<string, string>();

    for (const row of rows) {
      // ----------------------------------------------------------------
      // Phase 44 / POOPT-NOTIFY-01..03 + D-19: skip persistence for the
      // new 'no_po' and 'unmatched' statuses. Phase 45 owns the upsert
      // path for these rows (POOPT-PILL-*); Phase 44 only counts them
      // so the aggregated notifier downstream gets accurate numbers.
      // ----------------------------------------------------------------
      if (row.status === 'no_po' || row.status === 'unmatched') {
        // ----------------------------------------------------------------
        // Phase 45 / POOPT-PILL-01..05 (D-04/D-05/D-06): persist no_po and
        // unmatched rows directly. INSERT path when row.shipmentId is unset;
        // UPDATE path when Phase 44 dedup populated it from shipment_number.
        // Matched/'create'/'update' branches are NOT modified — they rely on
        // the Phase 43 enum DEFAULT 'matched' (D-07).
        // ----------------------------------------------------------------
        const cf = row.createFields ?? {};
        const milestoneFields: Record<string, string | null> = {};
        for (const col of TEMPLATE_COLUMNS) {
          // po_number is matched/created separately; mbl_number is not a shipments
          // column (it links via master_bill_id) — exclude both from the write.
          if (col.key === 'po_number' || col.key === 'mbl_number') continue;
          const v = cf[col.key];
          if (v !== undefined && v !== null) {
            milestoneFields[col.key] = v;
          }
        }

        const hbl = row.shipmentNumber?.trim() || null;

        // ST-019: another row in this upload already created/located the
        // shipment for this HBL — just add this row's container and move on.
        if (hbl && hblToShipmentId.has(hbl)) {
          const sid = hblToShipmentId.get(hbl)!;
          await insertShipmentContainerIfAbsent(client, accountId, sid, row.containerNumber, logger);
          continue;
        }

        // D-06: UPDATE path when Phase 44 dedup populated row.shipmentId.
        if (row.shipmentId) {
          const { error: updateError } = await client
            .from('shipments')
            .update({
              po_number: null,
              po_link_status: row.status,
              raw_po_reference: row.rawPoReference ?? null,
              updated_by: user.id,
              ...milestoneFields,
            })
            .eq('id', row.shipmentId)
            .eq('account_id', accountId);

          if (updateError) {
            logger.error(
              { ...ctx, shipmentId: row.shipmentId, status: row.status, error: updateError },
              'Failed to update no_po/unmatched shipment',
            );
            continue;
          }

          if (hbl) hblToShipmentId.set(hbl, row.shipmentId);
          await insertShipmentContainerIfAbsent(client, accountId, row.shipmentId, row.containerNumber, logger);

          totalUpdatedCount += 1;
          updatedShipmentIds.push(row.shipmentId);
          continue;
        }

        // D-05: INSERT path when no shipmentId (new shipment).
        const { data: inserted, error: insertError } = await client
          .from('shipments')
          .insert({
            account_id: accountId,
            po_number: null,
            po_link_status: row.status,
            raw_po_reference: row.rawPoReference ?? null,
            order_placement_date: row.orderPlacementDate ?? todayIso,
            status: 'created',
            phase: 'origin',
            is_at_risk: false,
            created_by: user.id,
            updated_by: user.id,
            ...milestoneFields,
          })
          .select('id')
          .single();

        if (insertError || !inserted) {
          logger.error(
            { ...ctx, status: row.status, error: insertError },
            'Failed to insert no_po/unmatched shipment',
          );
          continue;
        }

        if (hbl) hblToShipmentId.set(hbl, inserted.id);
        await insertShipmentContainerIfAbsent(client, accountId, inserted.id, row.containerNumber, logger);

        totalCreatedCount += 1;
        updatedShipmentIds.push(inserted.id);
        continue;
      }

      // ----------------------------------------------------------------
      // Phase 42 / SHIP-01 + SHIP-03 + SHIP-04: 'create' branch
      // ----------------------------------------------------------------
      if (row.status === 'create') {
        const hbl = row.shipmentNumber?.trim() || null;

        // ST-019: a prior row in this upload already created the shipment for
        // this HBL. Don't create a duplicate — just link this row's PO (the M:N
        // case: same HBL, different PO) and add its container to that shipment.
        if (hbl && hblToShipmentId.has(hbl)) {
          const sid = hblToShipmentId.get(hbl)!;
          if (row.purchaseOrderId) {
            const { error: linkError } = await client.from('po_shipment_links').upsert(
              {
                account_id: accountId,
                purchase_order_id: row.purchaseOrderId,
                shipment_id: sid,
              },
              { onConflict: 'purchase_order_id,shipment_id', ignoreDuplicates: true },
            );
            if (linkError) {
              logger.warn(
                { ...ctx, shipmentId: sid, purchaseOrderId: row.purchaseOrderId, error: linkError },
                'Eager po_shipment_links upsert failed for grouped row — relying on deferred trigger',
              );
            }
          }
          await insertShipmentContainerIfAbsent(client, accountId, sid, row.containerNumber, logger);
          continue;
        }

        // SHIP-03 / AC-06: if orderPlacementDate is still null (no booking_date,
        // no etd in the row), fall back to today's ISO date — server-side
        // `now()::date` evaluated at confirm time.
        const opd = row.orderPlacementDate ?? todayIso;

        // 1. Create the shipment (createShipment defaults: status='created', phase='origin').
        let newShipment: { id: string; po_number: string | null };
        try {
          newShipment = await createShipment(
            { accountId, poNumber: row.poNumber, orderPlacementDate: opd },
            user.id,
          );
        } catch (err) {
          logger.error(
            { ...ctx, poNumber: row.poNumber, error: err },
            'Failed to create shipment from upload row',
          );
          continue;
        }

        // 2. Apply milestone date / text fields from createFields.
        const cf = row.createFields ?? {};
        const updateFields: Record<string, string | null> = {};
        for (const col of TEMPLATE_COLUMNS) {
          if (col.key === 'po_number') continue; // already set via createShipment
          // mbl_number is not a shipments column — linked via master_bill_id below.
          if (col.key === 'mbl_number') continue;
          if (cf[col.key] !== undefined && cf[col.key] !== null) {
            updateFields[col.key] = cf[col.key]!;
          }
        }

        // Resolve origin/destination port text to canonical name + code.
        applyResolvedPort(updateFields, 'origin_location', 'origin_location_code', locationLookup);
        applyResolvedPort(updateFields, 'destination_location', 'destination_location_code', locationLookup);

        // Auto-recalculate phase + status based on populated milestones (no baseline).
        const { phase, status } = calculatePhaseAndStatus(
          {} as ShipmentRow, // empty record — there is no "before" state for a new shipment
          updateFields,
        );
        updateFields['phase'] = phase;
        updateFields['status'] = status;

        if (Object.keys(updateFields).length > 0) {
          const { error: updateError } = await client
            .from('shipments')
            .update(updateFields)
            .eq('id', newShipment.id)
            .eq('account_id', accountId);

          if (updateError) {
            logger.error(
              { ...ctx, shipmentId: newShipment.id, error: updateError },
              'Failed to apply milestone fields to newly-created shipment',
            );
          }
        }

        // 2b. MBL/MAWB: find-or-create the master bill and link the shipment.
        const createMasterBillId = await findOrCreateMasterBillId(
          client,
          accountId,
          cf['mbl_number'],
          user.id,
          logger,
        );
        if (createMasterBillId) {
          const { error: mblLinkError } = await client
            .from('shipments')
            .update({ master_bill_id: createMasterBillId })
            .eq('id', newShipment.id)
            .eq('account_id', accountId);
          if (mblLinkError) {
            logger.warn(
              { ...ctx, shipmentId: newShipment.id, error: mblLinkError },
              'Failed to link MBL/MAWB to newly-created shipment',
            );
          }
        }

        // 3. SHIP-04 / AC-07: eager po_shipment_links UPSERT if a PO matched at parse time.
        // GRACEFUL DEGRADE pattern (per CONTEXT critical_user_constraints): on any
        // error, log a warning but DO NOT throw — the shipment was already created,
        // which is the user's expected outcome. The deferred trigger from Plan 01
        // will catch the link if a future PO write happens.
        if (row.purchaseOrderId) {
          // Plan 01's RLS update with `OR can_manage_shipments` is what allows
          // this UPSERT for LSP users (who don't have purchase_orders.manage).
          const { error: linkError } = await client
            .from('po_shipment_links')
            .upsert(
              {
                account_id: accountId,
                purchase_order_id: row.purchaseOrderId,
                shipment_id: newShipment.id,
              },
              {
                onConflict: 'purchase_order_id,shipment_id',
                ignoreDuplicates: true,
              },
            );

          if (linkError) {
            logger.warn(
              {
                ...ctx,
                shipmentId: newShipment.id,
                purchaseOrderId: row.purchaseOrderId,
                error: linkError,
              },
              'Eager po_shipment_links upsert failed — relying on deferred trigger',
            );
          }
        }

        // ST-019: register this HBL so later same-HBL rows reuse this shipment
        // instead of creating duplicates, and add this row's container.
        if (hbl) hblToShipmentId.set(hbl, newShipment.id);
        await insertShipmentContainerIfAbsent(client, accountId, newShipment.id, row.containerNumber, logger);

        // 4. BR-03/BR-05/BR-06: risk recalc — milestone fields were applied AFTER
        // createShipment's internal recalc, so re-recalculate to catch new ETA/ATA.
        await recalculateShipmentRisk(client, newShipment.id, accountId);

        // Phase 42 UAT round 2 fix: a created shipment is counted ONLY in
        // totalCreatedCount. The previous code also added the populated milestone
        // field count to totalUpdatedCount, which surfaced in the post-import
        // toast as "11 shipments updated, 1 created" when 1 shipment was created
        // with 11 filled milestone fields. updatedCount now strictly counts
        // existing-shipment ROWS that were updated.
        totalCreatedCount += 1;
        updatedShipmentIds.push(newShipment.id);

        // (Per NOTE finding 11: per-field audit-log entries for create-row
        // milestone fields are out of scope for Phase 42. New shipments get
        // `created_by` via createShipment's existing auth-context handling.
        // The existing audit-log mechanism is for milestone-field CHANGES on
        // existing shipments. Revisit if compliance posture demands per-field
        // audit log entries for create rows.)

        continue;
      }

      // ----------------------------------------------------------------
      // Existing 'update' branch — unchanged behaviour
      // ----------------------------------------------------------------
      const { shipmentId, changes } = row;
      if (!shipmentId) {
        // Schema requires shipmentId on 'update' rows — but defensive guard.
        continue;
      }

      // Fetch current shipment to get latest values
      const { data: currentShipment, error: fetchError } = await client
        .from('shipments')
        .select('*')
        .eq('id', shipmentId)
        .eq('account_id', accountId)
        .single();

      if (fetchError || !currentShipment) {
        // Skip this row if shipment not found (may have been deleted concurrently)
        continue;
      }

      // ST-019: register this HBL (so any sibling rows reuse this shipment) and
      // add this row's container — re-uploads attach new containers to the
      // existing shipment without creating duplicates.
      {
        const hbl = row.shipmentNumber?.trim() || null;
        if (hbl) hblToShipmentId.set(hbl, shipmentId);
        await insertShipmentContainerIfAbsent(client, accountId, shipmentId, row.containerNumber, logger);
      }

      // Build update object. mbl_number is not a shipments column — capture it
      // for the master_bills link below and keep it out of the shipments write.
      const updateFields: Record<string, string | null> = {};
      let mblNumberChange: string | null = null;
      for (const change of changes) {
        if (change.field === 'mbl_number') {
          mblNumberChange = change.newValue;
          continue;
        }
        // §4: containers live in shipment_containers (written via
        // insertShipmentContainerIfAbsent above). Never overwrite the
        // back-compat shipments.container_number from an update row — parse no
        // longer emits this change, but guard defensively so a stray one can't
        // flip the field to the last row's container.
        if (change.field === 'container_number') {
          continue;
        }
        updateFields[change.field] = change.newValue;
      }

      // Resolve origin/destination port text to canonical name + code.
      applyResolvedPort(updateFields, 'origin_location', 'origin_location_code', locationLookup);
      applyResolvedPort(updateFields, 'destination_location', 'destination_location_code', locationLookup);

      // Process each change: ETD/ETA history + audit log
      for (const change of changes) {
        const { field, oldValue, newValue } = change;

        // BR-13/BR-14: ETD/ETA versioning
        if (field === 'etd' || field === 'eta') {
          const { data: existingHistory } = await client
            .from('shipment_eta_history')
            .select('id')
            .eq('shipment_id', shipmentId)
            .eq('field_name', field)
            .limit(1);

          const isInitial = !existingHistory || existingHistory.length === 0;

          await client.from('shipment_eta_history').insert({
            shipment_id: shipmentId,
            account_id: accountId,
            field_name: field,
            previous_value: isInitial ? null : oldValue,
            new_value: newValue,
            is_initial: isInitial,
            change_source: 'template',
            changed_by: user.id,
          });
        }

        // BR-10: Audit log
        await client.from('shipment_audit_log').insert({
          shipment_id: shipmentId,
          account_id: accountId,
          field_name: field,
          old_value: oldValue,
          new_value: newValue,
          change_source: 'template',
          changed_by: user.id,
          reason: null,
        });
      }

      // Auto-recalculate phase and status
      const { phase, status } = calculatePhaseAndStatus(
        currentShipment as ShipmentRow,
        updateFields,
      );
      updateFields['phase'] = phase;
      updateFields['status'] = status;

      // Apply update
      const { error: updateError } = await client
        .from('shipments')
        .update(updateFields)
        .eq('id', shipmentId)
        .eq('account_id', accountId);

      if (!updateError) {
        // Phase 42 UAT round 2 fix: count rows, not field-changes. Previously
        // `+= changes.length` so a single shipment with 4 milestone updates
        // showed as "4 shipments updated" in the toast.
        totalUpdatedCount += 1;
        updatedShipmentIds.push(shipmentId);

        // MBL/MAWB: find-or-create the master bill and link the shipment.
        if (mblNumberChange && mblNumberChange.trim()) {
          const updateMasterBillId = await findOrCreateMasterBillId(
            client,
            accountId,
            mblNumberChange,
            user.id,
            logger,
          );
          if (updateMasterBillId) {
            const { error: mblLinkError } = await client
              .from('shipments')
              .update({ master_bill_id: updateMasterBillId })
              .eq('id', shipmentId)
              .eq('account_id', accountId);
            if (mblLinkError) {
              logger.warn(
                { ...ctx, shipmentId, error: mblLinkError },
                'Failed to link MBL/MAWB to updated shipment',
              );
            }
          }
        }

        // BR-03/BR-05/BR-06: Recalculate risk after template import update
        await recalculateShipmentRisk(client, shipmentId, accountId);
      }
    }

    // "Assigned To": after PO links are written, fill each touched shipment's
    // vendor_relationship_id from the LSP that accepted its PO (only when the
    // shipment is currently Unassigned). Best-effort per shipment.
    for (const sid of [...new Set(updatedShipmentIds)]) {
      await applyAssignedLspFromPos(client, accountId, sid, logger);
    }

    // ----------------------------------------------------------------
    // Phase 44 / POOPT-NOTIFY-01..03: aggregated batch notification.
    // Awaited (not fire-and-forget) per D-11 so a notification-insert
    // failure surfaces in the same request scope. Mailer failures are
    // swallowed inside the service (logged warn-level per D-10) and do
    // NOT roll back the import. Service is a no-op when both
    // unmatchedCount and noPoCount are zero.
    // The admin client is required: notifications-insert grant is
    // service_role only, and the recipient resolution path reads
    // auth.users.email via auth.admin.listUsers() (see 44-04).
    // ----------------------------------------------------------------
    const noPoCount = rows.filter((r) => r.status === 'no_po').length;
    const unmatchedCount = rows.filter((r) => r.status === 'unmatched').length;

    const adminClient = getSupabaseServerAdminClient();
    const notifier = createUploadNotificationService(adminClient);
    await notifier.notifyUploadOutcome({
      accountId,
      accountSlug,
      fileName,
      summary: {
        updateCount: totalUpdatedCount,
        createCount: totalCreatedCount,
        skipCount: 0,
        errorCount: 0,
        unmatchedCount,
        noPoCount,
      },
    });

    // Invalidate shipment list and detail page caches so navigation shows fresh data
    revalidatePath('/home/[account]/shipments', 'page');
    for (const sid of [...new Set(updatedShipmentIds)]) {
      revalidatePath(`/home/[account]/shipments/${sid}`, 'page');
    }

    return {
      success: true,
      importRef,
      updatedCount: totalUpdatedCount,
      createdCount: totalCreatedCount,
      shipmentIds: [...new Set(updatedShipmentIds)],
    };
}
