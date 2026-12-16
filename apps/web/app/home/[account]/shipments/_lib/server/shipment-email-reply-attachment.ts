import 'server-only';

import ExcelJS from 'exceljs';

import { csvEscape, isXlsx } from './email-attachment-parser';
import { parseCsvLine, type ParsedRow } from './shipment-upload-core';

// ----------------------------------------------------------------
// Build the reply-email attachment: the sender's original file, unchanged,
// with one new trailing "Import Status" column reporting the per-row outcome.
// Output format matches what they sent (CSV in -> CSV out, XLSX in -> XLSX
// out). Does not touch parseShipmentTemplate/confirmShipmentImport — purely
// reads their already-computed ParsedRow[] results.
// ----------------------------------------------------------------

const STATUS_COLUMN_HEADER = 'Import Status';

function statusMessageForRow(row: ParsedRow): string {
  switch (row.status) {
    case 'create':
      return 'Uploaded successfully — new shipment created';
    case 'update':
      return 'Uploaded successfully — shipment updated';
    case 'skip':
      return row.warnings.length > 0
        ? `Skipped — ${row.warnings.join('; ')}`
        : 'Skipped — no changes detected';
    case 'error':
      return `Error — ${row.errorReason ?? 'this row could not be processed'}`;
    case 'no_po':
      return 'Error — PO number is missing for this row';
    case 'unmatched':
      return `Error — PO "${row.rawPoReference ?? ''}" was not found`;
    default:
      return '';
  }
}

export interface AnnotatedAttachment {
  filename: string;
  content: string; // base64
  contentType: string;
}

/**
 * @param normalizedCsv The CSV text already produced by attachmentToCsv() for
 *   this same email (identical to what parseShipmentTemplate consumed), so
 *   line-splitting here lines up 1:1 with each row's rowNumber.
 */
export async function buildAnnotatedReplyAttachment(params: {
  normalizedCsv: string;
  rows: ParsedRow[];
  originalFileName: string;
  originalMimeType: string | null | undefined;
}): Promise<AnnotatedAttachment> {
  const statusByRowNumber = new Map(
    params.rows.map((row) => [row.rowNumber, statusMessageForRow(row)]),
  );

  // Same split+filter parseShipmentTemplate uses internally (header row is
  // rowNumber 1; the first data row is rowNumber 2 = index 1 here).
  const lines = params.normalizedCsv
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');

  const annotatedLines = lines.map((line, index) => {
    if (index === 0) {
      return `${line},${csvEscape(STATUS_COLUMN_HEADER)}`;
    }
    const rowNumber = index + 1;
    const message = statusByRowNumber.get(rowNumber) ?? '';
    return `${line},${csvEscape(message)}`;
  });

  const baseName = params.originalFileName.replace(/\.(csv|xlsx)$/i, '');
  const wantsXlsx = isXlsx(params.originalFileName, params.originalMimeType);

  if (!wantsXlsx) {
    return {
      filename: `${baseName}-results.csv`,
      content: Buffer.from(annotatedLines.join('\r\n'), 'utf-8').toString('base64'),
      contentType: 'text/csv',
    };
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Shipments');
  for (const line of annotatedLines) {
    sheet.addRow(parseCsvLine(line));
  }
  const buffer = await workbook.xlsx.writeBuffer();

  return {
    filename: `${baseName}-results.xlsx`,
    content: Buffer.from(buffer as ArrayBuffer).toString('base64'),
    contentType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
