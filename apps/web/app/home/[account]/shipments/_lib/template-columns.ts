// ----------------------------------------------------------------
// Template columns — single source of truth for the upload template
// ----------------------------------------------------------------
//
// This file is intentionally OUTSIDE _lib/server/ and does NOT import
// `server-only`. The TEMPLATE_COLUMNS constant is consumed by both server
// callers (upload-actions.ts via _lib/server/template-config.ts re-export)
// and Client Components (upload-template-page.tsx — render the create-row
// "Changes" column with human-readable labels).
//
// CSV generation utilities and the `ShipmentRow` type stay in
// _lib/server/template-config.ts behind the `server-only` boundary.

export interface TemplateColumn {
  key: string;
  label: string;
  required: boolean;
  type?: 'date' | 'text';
}

/**
 * 17 columns that appear in the upload template.
 *
 * Note on special-cased keys (handled outside the generic key→shipments-column
 * mapping in upload-actions.ts / template-config.ts):
 *   - po_number:  used to match/create shipments, never written as a column
 *   - mbl_number: NOT a shipments column — resolved via shipments.master_bill_id
 *                 to the master_bills table (find-or-create + link on upload)
 *
 * Intentionally excludes:
 *   - order_placement_date: set at shipment creation (BR-01)
 *   - target_delivery_date: system-calculated
 */
export const TEMPLATE_COLUMNS: TemplateColumn[] = [
  // PO Number is REQUIRED on upload — a blank PO is a hard parse error (product
  // decision). A PO that's present but not yet on file still imports as
  // 'unmatched'.
  { key: 'po_number', label: 'PO Number', required: true, type: 'text' },
  // Shipment Number (HBL) is REQUIRED — it's the grouping key (ST-019); a blank
  // HBL is a hard parse error.
  { key: 'shipment_number', label: 'Shipment Number/HBL/HAWB', required: true, type: 'text' },
  // Identifiers + route grouped right after the shipment number.
  { key: 'mbl_number', label: 'MBL/MAWB', required: false, type: 'text' },
  { key: 'origin_location', label: 'Origin Port', required: false, type: 'text' },
  { key: 'destination_location', label: 'Destination Port', required: false, type: 'text' },
  { key: 'container_number', label: 'Container Number', required: false, type: 'text' },
  { key: 'booking_date', label: 'Booking Date', required: false, type: 'date' },
  { key: 'empty_pickup_date', label: 'Empty Pickup Date', required: false, type: 'date' },
  { key: 'container_loading_date', label: 'Container Loading Date', required: false, type: 'date' },
  { key: 'gate_in_date', label: 'Gate-In Date', required: false, type: 'date' },
  { key: 'etd', label: 'ETD', required: false, type: 'date' },
  { key: 'atd', label: 'ATD', required: false, type: 'date' },
  { key: 'eta', label: 'ETA', required: false, type: 'date' },
  { key: 'ata', label: 'ATA', required: false, type: 'date' },
  { key: 'customs_clearance_date', label: 'Customs Clearance Date', required: false, type: 'date' },
  { key: 'actual_delivery_date', label: 'Actual Delivery Date', required: false, type: 'date' },
  { key: 'empty_return_date', label: 'Empty Return Date', required: false, type: 'date' },
];
