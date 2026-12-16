import 'server-only';

import ExcelJS from 'exceljs';

import {
  PO_TEMPLATE_COLUMNS,
  PO_TEMPLATE_CALCULATED_COLUMNS,
  PO_HEADER_KEYS,
  LINE_ITEM_KEYS,
} from './po-template-config';

/**
 * Number of blank data rows in the template below the header rows.
 * Default 20. Exported so callers (preview tools, tests) can override.
 */
export const BLANK_ROW_COUNT = 20;

// ----------------------------------------------------------------
// ARGB fills — match the v1 PO_Upload_Template_v1.xlsx reference exactly.
// ----------------------------------------------------------------
export const FILL_REQUIRED       = 'FFFFF9C4' as const; // soft yellow — required cells
export const FILL_OPTIONAL       = 'FFE8F5E9' as const; // soft green — optional cells
export const FILL_CALCULATED     = 'FFF5F5F5' as const; // soft grey — Total column
export const FILL_TITLE_BAR      = 'FF1A1A2E' as const; // near-black navy — row 1 + section heads
export const FILL_SECTION_BANNER = 'FF16213E' as const; // dark navy — row 3 banners
export const FILL_COLUMN_HEADER  = 'FF2C3E50' as const; // slate blue — row 4 column headers
export const FONT_COLOR_LIGHT    = 'FFFFFFFF' as const; // white
export const FONT_COLOR_MUTED    = 'FF555555' as const; // dark grey — subtitle + Total values

// ----------------------------------------------------------------
// Number formats
// ----------------------------------------------------------------
const NUM_FMT_DATE        = 'dd/mm/yyyy';
const NUM_FMT_INT         = '0';
const NUM_FMT_TWO_DECIMAL = '0.00';
const NUM_FMT_TOTAL       = '#,##0.00';

// ----------------------------------------------------------------
// Worksheet names
// ----------------------------------------------------------------
const MAIN_SHEET_NAME         = 'Template';
const INSTRUCTIONS_SHEET_NAME = 'Instructions';
const LEGEND_SHEET_NAME       = 'Legend';

// ----------------------------------------------------------------
// Derived column addressing — computed at module load time, NOT hardcoded.
// ----------------------------------------------------------------
const PO_HEADER_COL_COUNT  = PO_HEADER_KEYS.length;            // 8
const LINE_ITEM_COL_COUNT  = LINE_ITEM_KEYS.length;            // 6
const TOTAL_COL_INDEX      = PO_HEADER_COL_COUNT + LINE_ITEM_COL_COUNT + 1; // 15
const QTY_COL_INDEX        = PO_HEADER_COL_COUNT + LINE_ITEM_KEYS.indexOf('qty') + 1;
const UNIT_PRICE_COL_INDEX = PO_HEADER_COL_COUNT + LINE_ITEM_KEYS.indexOf('unit_price') + 1;

// Column widths per v1 reference (A → O)
const COLUMN_WIDTHS = [18, 12, 14, 22, 12, 14, 12, 22, 18, 18, 30, 10, 14, 18, 14] as const;

/** Convert a 1-indexed column number (1..26) to its Excel letter (A..Z). */
function colLetter(index: number): string {
  if (index < 1 || index > 26) {
    throw new Error(`Column index ${index} out of range (1..26)`);
  }
  return String.fromCharCode(64 + index);
}

/**
 * Build the PO Upload Template as an XLSX buffer.
 *
 * Pure function — no DB, no env, no side effects. The route handler is responsible for
 * auth, logging, and HTTP response framing.
 *
 * @param opts.blankRowCount — override for BLANK_ROW_COUNT. Default 20.
 * @returns Promise<Buffer> — raw .xlsx bytes ready for NextResponse.
 */
export async function generatePoTemplate(opts?: { blankRowCount?: number }): Promise<Buffer> {
  const blankRowCount = opts?.blankRowCount ?? BLANK_ROW_COUNT;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Trizel';
  workbook.created = new Date();

  // ----------------------------------------------------------------
  // Main "Template" sheet — 4 header rows + N data rows
  // Row 1: Title bar           (merged A1:O1)
  // Row 2: Subtitle            (merged A2:O2)
  // Row 3: Section banners     (merged A3:H3, I3:N3, plus single O3)
  // Row 4: Column headers      (A4:O4)
  // Rows 5..(4+N): Data rows
  // ----------------------------------------------------------------
  const sheet = workbook.addWorksheet(MAIN_SHEET_NAME);

  COLUMN_WIDTHS.forEach((width, i) => {
    sheet.getColumn(i + 1).width = width;
  });

  const lastColLetter = colLetter(TOTAL_COL_INDEX); // 'O'

  // Row 1 — Title bar
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'PURCHASE ORDER UPLOAD TEMPLATE';
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_TITLE_BAR } };
  titleCell.font = { bold: true, size: 13, color: { argb: FONT_COLOR_LIGHT } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  // Row 2 — Subtitle
  sheet.mergeCells(`A2:${lastColLetter}2`);
  const subtitleCell = sheet.getCell('A2');
  subtitleCell.value =
    'One row per line item. Repeat PO header columns for each line item. Multiple POs can be included in one file.';
  subtitleCell.font = { size: 10, color: { argb: FONT_COLOR_MUTED } };
  subtitleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 18;

  // Row 3 — Section banners (merged ranges derived from config, NOT hardcoded)
  const poHeaderBannerRange = `A3:${colLetter(PO_HEADER_COL_COUNT)}3`;
  const lineItemBannerRange = `${colLetter(PO_HEADER_COL_COUNT + 1)}3:${colLetter(PO_HEADER_COL_COUNT + LINE_ITEM_COL_COUNT)}3`;

  sheet.mergeCells(poHeaderBannerRange);
  const poBannerCell = sheet.getCell('A3');
  poBannerCell.value = '◀  PO HEADER  (repeat for each line item row)';
  poBannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_SECTION_BANNER } };
  poBannerCell.font = { bold: true, size: 9, color: { argb: FONT_COLOR_LIGHT } };
  poBannerCell.alignment = { horizontal: 'center', vertical: 'middle' };

  sheet.mergeCells(lineItemBannerRange);
  const lineItemBannerCell = sheet.getCell(`${colLetter(PO_HEADER_COL_COUNT + 1)}3`);
  lineItemBannerCell.value = 'LINE ITEM  ▶';
  lineItemBannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_SECTION_BANNER } };
  lineItemBannerCell.font = { bold: true, size: 9, color: { argb: FONT_COLOR_LIGHT } };
  lineItemBannerCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // O3 — single cell, NOT merged (per v1 reference)
  const calcBannerCell = sheet.getCell(`${lastColLetter}3`);
  calcBannerCell.value = 'CALCULATED';
  calcBannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_SECTION_BANNER } };
  calcBannerCell.font = { bold: true, size: 9, color: { argb: FONT_COLOR_LIGHT } };
  calcBannerCell.alignment = { horizontal: 'center', vertical: 'middle' };

  sheet.getRow(3).height = 16;

  // Row 4 — Column headers (15 cells)
  PO_TEMPLATE_COLUMNS.forEach((col, i) => {
    const cell = sheet.getCell(`${colLetter(i + 1)}4`);
    cell.value = col.header;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_COLUMN_HEADER } };
    cell.font = { bold: true, size: 10, color: { argb: FONT_COLOR_LIGHT } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  const totalCalcCol = PO_TEMPLATE_CALCULATED_COLUMNS[0];
  if (!totalCalcCol) {
    throw new Error('po-template-generator: PO_TEMPLATE_CALCULATED_COLUMNS is empty');
  }
  const totalHeaderCell = sheet.getCell(`${lastColLetter}4`);
  totalHeaderCell.value = totalCalcCol.header; // 'Total'
  totalHeaderCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_COLUMN_HEADER } };
  totalHeaderCell.font = { bold: true, size: 10, color: { argb: FONT_COLOR_LIGHT } };
  totalHeaderCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(4).height = 30;

  // Rows 5..(4+blankRowCount) — data rows
  const firstDataRow = 5;
  const lastDataRow = 4 + blankRowCount;
  const qtyLetter = colLetter(QTY_COL_INDEX);             // 'L'
  const unitPriceLetter = colLetter(UNIT_PRICE_COL_INDEX); // 'M'

  for (let rowNum = firstDataRow; rowNum <= lastDataRow; rowNum++) {
    PO_TEMPLATE_COLUMNS.forEach((col, i) => {
      const cell = sheet.getCell(`${colLetter(i + 1)}${rowNum}`);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: col.required ? FILL_REQUIRED : FILL_OPTIONAL },
      };
      if (col.type === 'date') {
        cell.numFmt = NUM_FMT_DATE;
      } else if (col.key === 'qty') {
        cell.numFmt = NUM_FMT_INT;
      } else if (col.key === 'unit_price') {
        cell.numFmt = NUM_FMT_TWO_DECIMAL;
      }
    });
    // Total column — grey fill + per-row formula + #,##0.00 format + muted-grey font
    const totalCell = sheet.getCell(`${lastColLetter}${rowNum}`);
    totalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_CALCULATED } };
    totalCell.numFmt = NUM_FMT_TOTAL;
    totalCell.font = { size: 10, color: { argb: FONT_COLOR_MUTED } };
    totalCell.value = {
      formula: `IF(${qtyLetter}${rowNum}="","",${qtyLetter}${rowNum}*${unitPriceLetter}${rowNum})`,
    };
    // exceljs accepts formula WITHOUT the leading '=' — it's added on serialize.
    sheet.getRow(rowNum).height = 18;
  }

  // Freeze the 4 header rows so headers stay visible while editing data
  sheet.views = [{ state: 'frozen', xSplit: 0, ySplit: 4 }];

  // ----------------------------------------------------------------
  // Instructions sheet — two-column layout, 3 capped section bars
  // A1:B1 (HOW TO USE), A9:B9 (FIELD NOTES), A17:B17 (UPLOAD BEHAVIOUR)
  // ----------------------------------------------------------------
  const instructionsSheet = workbook.addWorksheet(INSTRUCTIONS_SHEET_NAME);
  instructionsSheet.getColumn(1).width = 22;
  instructionsSheet.getColumn(2).width = 80;

  const instructionsSectionHeaders: { row: number; text: string }[] = [
    { row: 1,  text: 'HOW TO USE THIS TEMPLATE' },
    { row: 9,  text: 'FIELD NOTES' },
    { row: 17, text: 'UPLOAD BEHAVIOUR' },
  ];

  for (const sh of instructionsSectionHeaders) {
    instructionsSheet.mergeCells(`A${sh.row}:B${sh.row}`);
    const cell = instructionsSheet.getCell(`A${sh.row}`);
    cell.value = sh.text;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_TITLE_BAR } };
    cell.font = { bold: true, size: 11, color: { argb: FONT_COLOR_LIGHT } };
    cell.alignment = { horizontal: 'left', vertical: 'middle' };
  }

  // Detail rows — STEP rows (3..7) get filled Col A; field/upload rows have bold Col A only.
  const instructionsDetailRows: { row: number; label: string; body: string }[] = [
    { row: 3,  label: 'STEP 1', body: 'One row per line item. For a PO with 5 line items, enter 5 rows — repeat the PO header columns (A–H) on each row.' },
    { row: 4,  label: 'STEP 2', body: 'Multiple POs in one file: simply continue adding rows. Group rows by PO Number for readability.' },
    { row: 5,  label: 'STEP 3', body: 'Required fields are marked with * in the column header and highlighted yellow. All other fields are optional (green).' },
    { row: 6,  label: 'STEP 4', body: 'Do not edit the Total column (column O) — it is auto-calculated from Qty × Unit Price.' },
    { row: 7,  label: 'STEP 5', body: 'Save the file as .xlsx and upload via Purchase Orders → Upload PO.' },
    { row: 10, label: 'PO Number',         body: "Your organisation's PO number. Used to match against existing POs in Trizel." },
    { row: 11, label: 'Order Date',        body: 'Format: DD/MM/YYYY' },
    { row: 12, label: 'Currency',          body: 'ISO 4217 code — AUD, USD, EUR, CNY, GBP etc.' },
    { row: 13, label: 'Revision',          body: 'Leave blank for first submission. Use 1, 2, 3 for revised POs.' },
    { row: 14, label: 'Pick Warehouse',    body: 'Leave blank if not applicable.' },
    { row: 15, label: 'Supplier Item No',  body: "Supplier's own item code. Optional but recommended for reconciliation." },
    { row: 18, label: 'New PO',            body: 'If the PO Number does not exist in Trizel, a new PO record is created.' },
    { row: 19, label: 'Existing PO',       body: 'If the PO Number already exists, the upload will update the existing record (upsert).' },
    { row: 20, label: 'Validation',        body: 'Rows with missing required fields will be flagged in the upload preview. Fix errors before confirming.' },
  ];

  for (const dr of instructionsDetailRows) {
    const aCell = instructionsSheet.getCell(`A${dr.row}`);
    const bCell = instructionsSheet.getCell(`B${dr.row}`);
    aCell.value = dr.label;
    bCell.value = dr.body;
    bCell.alignment = { wrapText: true, vertical: 'top' };

    if (dr.row >= 3 && dr.row <= 7) {
      // STEP rows: Col A filled with column-header background, white bold, centered
      aCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_COLUMN_HEADER } };
      aCell.font = { bold: true, color: { argb: FONT_COLOR_LIGHT } };
      aCell.alignment = { horizontal: 'center', vertical: 'middle' };
    } else {
      // FIELD NOTES + UPLOAD BEHAVIOUR rows: Col A bold, no fill
      aCell.font = { bold: true };
      aCell.alignment = { vertical: 'top' };
    }
  }

  // ----------------------------------------------------------------
  // Legend sheet — two-column layout, A1:B1 title bar + 3 swatch rows
  // ----------------------------------------------------------------
  const legendSheet = workbook.addWorksheet(LEGEND_SHEET_NAME);
  legendSheet.getColumn(1).width = 28;
  legendSheet.getColumn(2).width = 50;

  legendSheet.mergeCells('A1:B1');
  const legendTitleCell = legendSheet.getCell('A1');
  legendTitleCell.value = 'COLOUR LEGEND';
  legendTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL_TITLE_BAR } };
  legendTitleCell.font = { bold: true, size: 11, color: { argb: FONT_COLOR_LIGHT } };
  legendTitleCell.alignment = { horizontal: 'left', vertical: 'middle' };

  const legendSwatches: { row: number; label: string; body: string; fill: string }[] = [
    { row: 3, label: 'Yellow', body: 'Required field — must be filled in', fill: FILL_REQUIRED },
    { row: 4, label: 'Green',  body: 'Optional field — leave blank if not applicable', fill: FILL_OPTIONAL },
    { row: 5, label: 'Grey',   body: 'Calculated — do not edit', fill: FILL_CALCULATED },
  ];
  for (const ls of legendSwatches) {
    const aCell = legendSheet.getCell(`A${ls.row}`);
    const bCell = legendSheet.getCell(`B${ls.row}`);
    aCell.value = ls.label;
    aCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ls.fill } };
    aCell.font = { bold: true };
    aCell.alignment = { horizontal: 'left', vertical: 'middle' };
    bCell.value = ls.body;
    bCell.alignment = { wrapText: true, vertical: 'middle' };
  }

  // ----------------------------------------------------------------
  // Write + return
  // ----------------------------------------------------------------
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}
