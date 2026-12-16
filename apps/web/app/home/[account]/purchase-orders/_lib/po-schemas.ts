import { z } from 'zod';

// --------------------------------------------------------
// Existing schemas (Phase 24)
// --------------------------------------------------------

export type PurchaseOrderListItem = {
  id: string;
  po_number: string;
  store_name: string | null;
  country: string | null;
  po_type: 'ex_china' | 'local_pick';
  status: 'draft' | 'active' | 'shipped' | 'closed';
  created_at: string;
  line_item_count: number;
};

// --------------------------------------------------------
// Phase 26: PO-Shipment Linkage schemas
// --------------------------------------------------------

export type PoSearchResult = {
  id: string;
  po_number: string;
  store_name: string | null;
  country: string | null;
};

export type LinkedShipment = {
  link_id: string;
  shipment_id: string;
  shipment_number: string | null;
  status: string;
  eta: string | null;
  container_count: number;
};

export const SearchPurchaseOrdersSchema = z.object({
  accountId: z.string().uuid(),
  query: z.string().min(2).max(100),
});

export const LinkShipmentToPoSchema = z.object({
  accountId: z.string().uuid(),
  purchaseOrderId: z.string().uuid(),
  shipmentId: z.string().uuid(),
});

export const UnlinkShipmentFromPoSchema = z.object({
  accountId: z.string().uuid(),
  linkId: z.string().uuid(),
});

export const SearchShipmentsForLinkSchema = z.object({
  accountId: z.string().uuid(),
  query: z.string().min(2).max(100),
  excludePoId: z.string().uuid(),
});

// --------------------------------------------------------
// Phase 27: PO Status Management schemas and types
// --------------------------------------------------------

/**
 * Valid status transitions map.
 * Key = current status, Value = allowed next statuses.
 * draft can only move to active (legacy — multi-PO upload now creates POs directly in active status).
 * closed is terminal — no transitions out.
 */
export const VALID_STATUS_TRANSITIONS: Record<string, string[]> = {
  draft: ['active'],
  active: ['shipped', 'closed'],
  shipped: ['closed'],
  closed: [],
};

/**
 * Schema for the updatePoStatusAction server action.
 */
export const UpdatePoStatusSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  accountId: z.string().uuid(),
  newStatus: z.enum(['active', 'shipped', 'closed']),
});

/**
 * A single entry from the po_audit_log table, enriched with user display info.
 */
export type PoAuditLogEntry = {
  id: string;
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  changed_by: string | null;
  change_source: 'user' | 'system';
  created_at: string;
  changed_by_name: string | null;
  changed_by_email: string | null;
};

// --------------------------------------------------------
// TRZ-61: Per-upload change history
// --------------------------------------------------------

/**
 * A single entry from the po_upload_history table, enriched with user display info.
 * One entry per confirmed upload (including the first).
 */
export type PoUploadHistoryEntry = {
  id: string;
  revision_number: number;
  raw_file_name: string | null;
  new_line_item_count: number;
  summary: string;
  uploaded_by: string | null;
  uploaded_by_name: string | null;
  uploaded_by_email: string | null;
  uploaded_at: string;
};
