import 'server-only';

import { revalidatePath } from 'next/cache';

import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// ----------------------------------------------------------------
// Target Delivery Date bulk upload (server-only, NOT 'use server').
//
// A narrow, dedicated upload for HBL + Target Delivery Date pairs — separate
// from the general shipment milestone template (shipment-upload-core.ts)
// because the semantics differ: target_delivery_date is normally
// system-calculated (BR-03, see risk-engine.ts), so writing it here also
// flips shipments.target_delivery_date_source to 'manual' so the risk engine
// stops recalculating it out from under this upload on the next milestone
// edit / lead-time config change.
//
// Kept server-only (not 'use server') for the same reason as
// shipment-upload-core.ts: parse/confirm logic can be unit tested and reused
// without pulling in the Next.js server-action machinery.
// ----------------------------------------------------------------

// parseCsvLine/normalizeDateValue are intentionally duplicated (not imported)
// from shipment-upload-core.ts — that module pulls in the full shipment
// upload dependency graph (notification service, admin client, etc.), which
// this narrow, single-purpose upload doesn't need.

/** Parse a single CSV line handling quoted fields with embedded commas. */
function parseCsvLine(line: string): string[] {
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

/** Normalize a date string to YYYY-MM-DD. Returns null value for an empty input. */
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

  return { value: null, error: 'Invalid date format. Use YYYY-MM-DD' };
}

// ----------------------------------------------------------------
// Zod schemas
// ----------------------------------------------------------------

export const ParseTargetDeliveryUploadSchema = z.object({
  accountId: z.string().uuid(),
  fileContent: z.string(),
  fileName: z.string(),
});

export const ConfirmTargetDeliveryUploadSchema = z.object({
  accountId: z.string().uuid(),
  rows: z.array(
    z.object({
      shipmentId: z.string().uuid(),
      shipmentNumber: z.string(),
      oldValue: z.string().nullable(),
      newValue: z.string(),
    }),
  ),
});

// ----------------------------------------------------------------
// Shared types
// ----------------------------------------------------------------

export interface ParsedTargetDeliveryRow {
  rowNumber: number;
  shipmentNumber: string;
  shipmentId: string | null;
  status: 'update' | 'no_change' | 'unmatched' | 'duplicate' | 'error';
  errorReason?: string;
  oldValue: string | null;
  newValue: string | null;
}

export interface TargetDeliveryParseResult {
  success: true;
  fileName: string;
  totalRows: number;
  rows: ParsedTargetDeliveryRow[];
  summary: {
    updateCount: number;
    noChangeCount: number;
    unmatchedCount: number;
    duplicateCount: number;
    errorCount: number;
  };
}

export interface TargetDeliveryParseError {
  success: false;
  error: string;
  expected?: string[];
  actual?: string[];
}

const EXPECTED_HEADERS = ['HBL', 'Target Delivery Date'];

// ----------------------------------------------------------------
// parseTargetDeliveryUpload
// ----------------------------------------------------------------

export async function parseTargetDeliveryUpload(
  client: SupabaseClient,
  data: z.infer<typeof ParseTargetDeliveryUploadSchema>,
): Promise<TargetDeliveryParseResult | TargetDeliveryParseError> {
  const lines = data.fileContent
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return { success: false, error: 'The file is empty' };
  }

  const headerLine = lines[0];
  if (!headerLine) {
    return { success: false, error: 'The file is empty' };
  }
  const headerCells = parseCsvLine(headerLine).map((h) => h.trim());

  const hblIdx = headerCells.findIndex((h) => /^hbl/i.test(h) || /shipment number/i.test(h));
  const dateIdx = headerCells.findIndex((h) => /target delivery/i.test(h));

  if (hblIdx === -1 || dateIdx === -1) {
    return {
      success: false,
      error: 'invalid_headers',
      expected: EXPECTED_HEADERS,
      actual: headerCells,
    };
  }

  const dataLines = lines.slice(1);

  if (dataLines.length === 0) {
    return { success: false, error: 'No data rows found in the file' };
  }

  // Pass 1: parse + validate each row in isolation.
  const rows: ParsedTargetDeliveryRow[] = [];
  const hblToRowNumbers = new Map<string, number[]>();

  dataLines.forEach((line, i) => {
    const rowNumber = i + 2; // account for header row, 1-indexed
    const cells = parseCsvLine(line);
    const rawHbl = (cells[hblIdx] ?? '').trim();
    const rawDate = (cells[dateIdx] ?? '').trim();

    if (!rawHbl) {
      rows.push({
        rowNumber,
        shipmentNumber: '',
        shipmentId: null,
        status: 'error',
        errorReason: 'Missing HBL',
        oldValue: null,
        newValue: null,
      });
      return;
    }

    if (!rawDate) {
      rows.push({
        rowNumber,
        shipmentNumber: rawHbl,
        shipmentId: null,
        status: 'error',
        errorReason: 'Missing Target Delivery Date',
        oldValue: null,
        newValue: null,
      });
      return;
    }

    const { value: normalizedDate, error: dateError } = normalizeDateValue(rawDate);
    if (dateError || !normalizedDate) {
      rows.push({
        rowNumber,
        shipmentNumber: rawHbl,
        shipmentId: null,
        status: 'error',
        errorReason: dateError ?? 'Invalid date format',
        oldValue: null,
        newValue: null,
      });
      return;
    }

    const list = hblToRowNumbers.get(rawHbl) ?? [];
    list.push(rowNumber);
    hblToRowNumbers.set(rawHbl, list);

    rows.push({
      rowNumber,
      shipmentNumber: rawHbl,
      shipmentId: null,
      status: 'update', // provisional — resolved against matched shipments below
      oldValue: null,
      newValue: normalizedDate,
    });
  });

  // Duplicate HBL within the file itself — ambiguous which date should win.
  for (const [hbl, rowNumbers] of hblToRowNumbers) {
    if (rowNumbers.length > 1) {
      for (const row of rows) {
        if (row.shipmentNumber === hbl && row.status === 'update') {
          row.status = 'duplicate';
          row.errorReason = `HBL "${hbl}" appears on rows ${rowNumbers.join(', ')} — remove the duplicates and re-upload`;
        }
      }
    }
  }

  // Pass 2: batch-match against shipments by HBL (shipment_number), scoped to
  // the account — same matching convention as shipment-upload-core.ts.
  const hblsToMatch = [...hblToRowNumbers.keys()].filter(
    (hbl) => (hblToRowNumbers.get(hbl)?.length ?? 0) === 1,
  );

  if (hblsToMatch.length > 0) {
    const { data: shipments, error: matchError } = await client
      .from('shipments')
      .select('id, shipment_number, target_delivery_date')
      .eq('account_id', data.accountId)
      .in('shipment_number', hblsToMatch);

    if (matchError) {
      return { success: false, error: `Failed to match shipments: ${matchError.message}` };
    }

    const byHbl = new Map<string, { id: string; target_delivery_date: string | null }[]>();
    for (const s of shipments ?? []) {
      if (!s.shipment_number) continue;
      const list = byHbl.get(s.shipment_number) ?? [];
      list.push({ id: s.id, target_delivery_date: s.target_delivery_date });
      byHbl.set(s.shipment_number, list);
    }

    for (const row of rows) {
      if (row.status !== 'update') continue;

      const matches = byHbl.get(row.shipmentNumber) ?? [];

      if (matches.length === 0) {
        row.status = 'unmatched';
        row.errorReason = `No shipment found with HBL "${row.shipmentNumber}"`;
        continue;
      }

      if (matches.length > 1) {
        // Multiple shipments share this HBL on file — ambiguous target.
        row.status = 'duplicate';
        row.errorReason = `${matches.length} shipments share HBL "${row.shipmentNumber}" — resolve the duplicate before uploading`;
        continue;
      }

      const shipment = matches[0]!;
      row.shipmentId = shipment.id;
      row.oldValue = shipment.target_delivery_date;

      if (shipment.target_delivery_date === row.newValue) {
        row.status = 'no_change';
      }
    }
  }

  const summary = rows.reduce(
    (acc, row) => {
      if (row.status === 'update') acc.updateCount++;
      else if (row.status === 'no_change') acc.noChangeCount++;
      else if (row.status === 'unmatched') acc.unmatchedCount++;
      else if (row.status === 'duplicate') acc.duplicateCount++;
      else if (row.status === 'error') acc.errorCount++;
      return acc;
    },
    { updateCount: 0, noChangeCount: 0, unmatchedCount: 0, duplicateCount: 0, errorCount: 0 },
  );

  return {
    success: true,
    fileName: data.fileName,
    totalRows: dataLines.length,
    rows,
    summary,
  };
}

// ----------------------------------------------------------------
// confirmTargetDeliveryUpdate
// ----------------------------------------------------------------

export interface ConfirmTargetDeliveryResult {
  success: true;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  errors: { shipmentNumber: string; reason: string }[];
}

const CONFIRM_REASON = 'Bulk uploaded via Target Delivery Date import';

export async function confirmTargetDeliveryUpdate(
  client: SupabaseClient,
  user: { id: string },
  data: z.infer<typeof ConfirmTargetDeliveryUploadSchema>,
): Promise<ConfirmTargetDeliveryResult> {
  let updatedCount = 0;
  let skippedCount = 0;
  const errors: { shipmentNumber: string; reason: string }[] = [];

  for (const row of data.rows) {
    if (row.oldValue === row.newValue) {
      skippedCount++;
      continue;
    }

    // Guard: only a manageable (non-cancelled, permitted) shipment can be
    // updated — same guard used by the single milestone-edit action.
    const { data: canManage } = await client.rpc('is_shipment_manageable', {
      p_shipment_id: row.shipmentId,
    });

    if (!canManage) {
      errors.push({
        shipmentNumber: row.shipmentNumber,
        reason: 'Not permitted, or the shipment has been cancelled',
      });
      continue;
    }

    const { error: updateError } = await client
      .from('shipments')
      .update({
        target_delivery_date: row.newValue,
        target_delivery_date_source: 'manual',
        updated_by: user.id,
      })
      .eq('id', row.shipmentId)
      .eq('account_id', data.accountId);

    if (updateError) {
      errors.push({ shipmentNumber: row.shipmentNumber, reason: updateError.message });
      continue;
    }

    await client.from('shipment_audit_log').insert({
      shipment_id: row.shipmentId,
      account_id: data.accountId,
      field_name: 'target_delivery_date',
      old_value: row.oldValue,
      new_value: row.newValue,
      change_source: 'manual',
      changed_by: user.id,
      reason: CONFIRM_REASON,
    });

    updatedCount++;
  }

  if (updatedCount > 0) {
    revalidatePath('/home/[account]/shipments', 'page');
  }

  return {
    success: true,
    updatedCount,
    skippedCount,
    errorCount: errors.length,
    errors,
  };
}
