import 'server-only';

import ExcelJS from 'exceljs';

// ----------------------------------------------------------------
// Email attachment → CSV text.
//
// The shipment import core (shipment-upload-core.ts) parses the standard CSV
// template. Email attachments may be CSV or XLSX, so this module normalises an
// attachment into CSV text the core can consume. XLSX is converted to the same
// header+rows shape using exceljs (chosen over `xlsx`/SheetJS, which has open
// security advisories).
// ----------------------------------------------------------------

const CSV_EXTENSIONS = ['.csv'];
const XLSX_EXTENSIONS = ['.xlsx'];

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

/** True when the attachment is a CSV or XLSX we know how to parse. */
export function isSupportedShipmentAttachment(
  fileName: string,
  mimeType: string | null | undefined,
): boolean {
  const ext = extensionOf(fileName);
  if (CSV_EXTENSIONS.includes(ext) || XLSX_EXTENSIONS.includes(ext)) return true;
  const mime = (mimeType ?? '').toLowerCase();
  return (
    mime.includes('csv') ||
    mime.includes('spreadsheetml') || // xlsx
    mime === 'application/vnd.ms-excel'
  );
}

export function isXlsx(fileName: string, mimeType: string | null | undefined): boolean {
  if (XLSX_EXTENSIONS.includes(extensionOf(fileName))) return true;
  const mime = (mimeType ?? '').toLowerCase();
  return mime.includes('spreadsheetml');
}

/** Quote a CSV field if it contains a comma, quote, or newline. */
export function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Render an exceljs cell value as a plain string for CSV output. */
function stringifyCell(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const obj = value as unknown as Record<string, unknown>;
    if (typeof obj.text === 'string') return obj.text;
    if ('result' in obj && obj.result !== undefined && obj.result !== null) {
      return String(obj.result);
    }
    if ('hyperlink' in obj && typeof obj.hyperlink === 'string') {
      return obj.hyperlink;
    }
    return '';
  }
  return String(value);
}

async function xlsxToCsv(bytes: Buffer): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  // @types/node's generic Buffer vs exceljs's Buffer typing — cast to exceljs's
  // own expected param type; safe at runtime.
  await workbook.xlsx.load(
    bytes as unknown as Parameters<typeof workbook.xlsx.load>[0],
  );

  const sheet = workbook.worksheets[0];
  if (!sheet) return '';

  // Use a fixed column count (from the widest header) so every row lines up
  // with the template's column order even when trailing cells are blank.
  const columnCount = sheet.columnCount;
  const lines: string[] = [];

  sheet.eachRow((row) => {
    const cells: string[] = [];
    for (let col = 1; col <= columnCount; col++) {
      cells.push(csvEscape(stringifyCell(row.getCell(col).value).trim()));
    }
    // Skip fully-empty rows so trailing blank lines don't become bad rows.
    if (cells.some((c) => c.length > 0)) {
      lines.push(cells.join(','));
    }
  });

  return lines.join('\n');
}

/** Strip a UTF-8 BOM that Excel-exported CSVs often carry. */
function decodeCsv(bytes: Buffer): string {
  const text = bytes.toString('utf-8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Convert a CSV or XLSX attachment into CSV text. Throws if the type is not
 * supported (callers should gate with isSupportedShipmentAttachment first).
 */
export async function attachmentToCsv(
  bytes: Buffer,
  fileName: string,
  mimeType: string | null | undefined,
): Promise<string> {
  if (isXlsx(fileName, mimeType)) {
    return xlsxToCsv(bytes);
  }
  if (isSupportedShipmentAttachment(fileName, mimeType)) {
    return decodeCsv(bytes);
  }
  throw new Error(`Unsupported attachment type: ${fileName} (${mimeType ?? 'unknown'})`);
}
