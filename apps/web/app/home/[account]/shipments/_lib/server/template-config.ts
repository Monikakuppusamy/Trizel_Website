import 'server-only';

import { Tables } from '@kit/supabase/database';

import { TEMPLATE_COLUMNS, type TemplateColumn } from '../template-columns';

export type ShipmentRow = Tables<'shipments'>;

// Re-export the client-safe column metadata for existing server callers.
// `TEMPLATE_COLUMNS` and `TemplateColumn` live in `../template-columns`
// because Client Components (upload-template-page.tsx) need them too;
// hoisting kept them out from behind the `server-only` boundary.
export { TEMPLATE_COLUMNS, type TemplateColumn };

// ----------------------------------------------------------------
// CSV generation utilities
// ----------------------------------------------------------------

/**
 * Format a date value from the shipment row to YYYY-MM-DD or empty string.
 */
function formatDateCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const str = String(value);
  // If already in YYYY-MM-DD format, return as-is (strip time portion if present)
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  return str;
}

/**
 * Escape a CSV field value. Wraps in quotes if it contains commas, quotes, or newlines.
 */
function escapeCsvField(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * generateTemplateCSV — returns a CSV string pre-filled with current shipment data.
 *
 * Per locked decision: template download is pre-filled with current shipment data
 * so users can modify specific dates and re-upload.
 */
export function generateTemplateCSV(shipments: ShipmentRow[]): string {
  const headers = TEMPLATE_COLUMNS.map((col) => col.label).join(',');

  const rows = shipments.map((shipment) => {
    const fields = TEMPLATE_COLUMNS.map((col) => {
      const key = col.key as keyof ShipmentRow;
      const raw = shipment[key];

      if (col.type === 'date') {
        return escapeCsvField(formatDateCell(raw));
      }

      // Text fields
      return escapeCsvField(raw !== null && raw !== undefined ? String(raw) : '');
    });
    return fields.join(',');
  });

  return [headers, ...rows].join('\n');
}

/**
 * generateBlankTemplateCSV — returns just the header row with no data rows.
 *
 * Used when the account has no shipments yet.
 */
export function generateBlankTemplateCSV(): string {
  return TEMPLATE_COLUMNS.map((col) => col.label).join(',');
}
