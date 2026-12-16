import 'server-only';

import { z } from 'zod';

import {
  type ConfirmImportSchema,
  type ParsedRow,
} from './shipment-upload-core';

export type ConfirmRow = z.infer<typeof ConfirmImportSchema>['rows'][number];

/**
 * Map parsed rows to the confirm payload, mirroring the UI's confirm mapping
 * (upload-template-page.tsx). Only importable rows are kept — errors and
 * unchanged (skip) rows are dropped per the "import valid, report the rest"
 * policy.
 */
export function toConfirmRows(rows: ParsedRow[]): ConfirmRow[] {
  return rows
    .filter(
      (r) =>
        (r.status === 'update' && r.shipmentId) ||
        r.status === 'create' ||
        r.status === 'no_po' ||
        r.status === 'unmatched',
    )
    .map((r): ConfirmRow => {
      if (r.status === 'no_po' || r.status === 'unmatched') {
        return {
          status: r.status,
          shipmentId: r.shipmentId ?? null,
          poNumber: r.poNumber,
          purchaseOrderId: null,
          orderPlacementDate: r.orderPlacementDate ?? null,
          changes: [],
          createFields: r.createFields ?? {},
          rawPoReference: r.rawPoReference ?? null,
          shipmentNumber: r.shipmentNumber ?? null,
          containerNumber: r.containerNumber ?? null,
        };
      }
      if (r.status === 'create') {
        return {
          status: 'create',
          shipmentId: null,
          poNumber: r.poNumber,
          purchaseOrderId: r.purchaseOrderId ?? null,
          orderPlacementDate: r.orderPlacementDate ?? null,
          changes: [],
          createFields: r.createFields ?? {},
          shipmentNumber: r.shipmentNumber ?? null,
          containerNumber: r.containerNumber ?? null,
        };
      }
      return {
        status: 'update',
        shipmentId: r.shipmentId,
        poNumber: r.poNumber,
        purchaseOrderId: null,
        orderPlacementDate: null,
        changes: r.changes.map((c) => ({
          field: c.field,
          oldValue: c.oldValue,
          newValue: c.newValue,
        })),
        shipmentNumber: r.shipmentNumber ?? null,
        containerNumber: r.containerNumber ?? null,
      };
    });
}
