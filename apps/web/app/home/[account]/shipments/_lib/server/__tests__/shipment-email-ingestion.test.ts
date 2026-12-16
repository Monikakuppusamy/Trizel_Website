import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';

import {
  attachmentToCsv,
  isSupportedShipmentAttachment,
} from '../email-attachment-parser';
import { normalizeSenderEmail } from '../shipment-email-allowlist';
import { toConfirmRows } from '../shipment-email-confirm-mapping';
import type { ParsedRow } from '../shipment-upload-core';

// ----------------------------------------------------------------
// email-attachment-parser
// ----------------------------------------------------------------

describe('isSupportedShipmentAttachment', () => {
  it('accepts CSV by extension and by mime', () => {
    expect(isSupportedShipmentAttachment('shipments.csv', 'text/plain')).toBe(true);
    expect(isSupportedShipmentAttachment('x', 'text/csv')).toBe(true);
  });

  it('accepts XLSX by extension and by mime', () => {
    expect(isSupportedShipmentAttachment('book.xlsx', undefined)).toBe(true);
    expect(
      isSupportedShipmentAttachment(
        'x',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ),
    ).toBe(true);
  });

  it('rejects unsupported types (pdf/image)', () => {
    expect(isSupportedShipmentAttachment('doc.pdf', 'application/pdf')).toBe(false);
    expect(isSupportedShipmentAttachment('photo.png', 'image/png')).toBe(false);
  });
});

describe('attachmentToCsv', () => {
  it('decodes a CSV buffer and strips a UTF-8 BOM', async () => {
    const csv = 'PO Number,Shipment Number/HBL/HAWB\nLOV1,HBL1';
    const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(csv)]);

    const out = await attachmentToCsv(withBom, 'ship.csv', 'text/csv');

    expect(out.startsWith('PO Number')).toBe(true);
    expect(out).toContain('LOV1,HBL1');
  });

  it('converts an XLSX sheet to CSV text (header + rows)', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['PO Number', 'Shipment Number/HBL/HAWB', 'Container Number']);
    ws.addRow(['LOV1', 'HBL1', 'CONT-A']);
    ws.addRow(['LOV2', 'HBL2', 'CONT-B']);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());

    const out = await attachmentToCsv(
      buffer,
      'ship.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    const lines = out.split('\n');

    expect(lines[0]).toBe('PO Number,Shipment Number/HBL/HAWB,Container Number');
    expect(lines[1]).toBe('LOV1,HBL1,CONT-A');
    expect(lines[2]).toBe('LOV2,HBL2,CONT-B');
  });

  it('throws on an unsupported attachment type', async () => {
    await expect(
      attachmentToCsv(Buffer.from('x'), 'doc.pdf', 'application/pdf'),
    ).rejects.toThrow();
  });
});

// ----------------------------------------------------------------
// shipment-email-allowlist (pure helper)
// ----------------------------------------------------------------

describe('normalizeSenderEmail', () => {
  it('extracts the address from a "Name <email>" value and lowercases it', () => {
    expect(normalizeSenderEmail('Jane Doe <Jane@Acme.COM>')).toBe('jane@acme.com');
  });

  it('handles a bare address', () => {
    expect(normalizeSenderEmail('  Ops@LSP.io ')).toBe('ops@lsp.io');
  });

  it('returns empty string for nullish input', () => {
    expect(normalizeSenderEmail(null)).toBe('');
    expect(normalizeSenderEmail(undefined)).toBe('');
  });
});

// ----------------------------------------------------------------
// shipment-email-confirm-mapping
// ----------------------------------------------------------------

function row(partial: Partial<ParsedRow>): ParsedRow {
  return {
    rowNumber: 1,
    poNumber: 'LOV1',
    shipmentId: null,
    status: 'create',
    changes: [],
    warnings: [],
    purchaseOrderId: null,
    ...partial,
  };
}

describe('toConfirmRows', () => {
  it('keeps create/update/unmatched rows and drops error + unchanged rows', () => {
    const rows: ParsedRow[] = [
      row({ status: 'create', purchaseOrderId: 'po-1' }),
      row({ status: 'update', shipmentId: 'ship-1' }),
      row({ status: 'unmatched', rawPoReference: 'TYPO' }),
      row({ status: 'error', errorReason: 'PO Number is required' }),
      row({ status: 'skip', shipmentId: 'ship-2' }),
    ];

    const mapped = toConfirmRows(rows);

    expect(mapped.map((r) => r.status)).toEqual(['create', 'update', 'unmatched']);
  });

  it('drops an update row without a shipmentId (defensive)', () => {
    expect(toConfirmRows([row({ status: 'update', shipmentId: null })])).toHaveLength(0);
  });

  it('carries HBL + container onto the confirm payload', () => {
    const [mapped] = toConfirmRows([
      row({ status: 'create', shipmentNumber: 'HBL1', containerNumber: 'CONT-A' }),
    ]);

    expect(mapped?.shipmentNumber).toBe('HBL1');
    expect(mapped?.containerNumber).toBe('CONT-A');
  });
});
