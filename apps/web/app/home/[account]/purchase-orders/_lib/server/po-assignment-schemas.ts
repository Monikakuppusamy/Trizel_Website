import { z } from 'zod';

/**
 * Schemas for the Purchase Order -> LSP assignment feature.
 * A shipper assigns a PO to an LSP (vendor) for a chosen rate-card lane;
 * the LSP accepts/declines.
 * Purchase order to LSP
 */

export const AssignPoToLspSchema = z.object({
  // Shipper (PO owner) account id
  accountId: z.string().uuid(),
  purchaseOrderId: z.string().uuid(),
  // The LSP/vendor account being assigned
  lspAccountId: z.string().uuid(),
  // Provenance of the shipper's choice on the comparison screen
  vendorRelationshipId: z.string().uuid().nullish(),
  rateCardId: z.string().uuid().nullish(),
  lanePairId: z.string().uuid().nullish(),
  notes: z.string().max(2000).optional(),
});

export const CancelPoAssignmentSchema = z.object({
  accountId: z.string().uuid(),
  assignmentId: z.string().uuid(),
});

export const BulkAssignPosToLspSchema = z.object({
  // Shipper (PO owner) account id
  accountId: z.string().uuid(),
  // The selected POs (must share the same route — validated server-side)
  purchaseOrderIds: z.array(z.string().uuid()).min(1).max(200),
  // The chosen lane / vendor applied to all selected POs
  lspAccountId: z.string().uuid(),
  vendorRelationshipId: z.string().uuid().nullish(),
  rateCardId: z.string().uuid().nullish(),
  lanePairId: z.string().uuid().nullish(),
});

export const AcceptPoAssignmentSchema = z.object({
  // LSP account accepting the assignment
  accountId: z.string().uuid(),
  assignmentId: z.string().uuid(),
});

export const DeclinePoAssignmentSchema = z.object({
  accountId: z.string().uuid(),
  assignmentId: z.string().uuid(),
  reason: z.string().max(2000).optional(),
});

export type AssignPoToLspInput = z.infer<typeof AssignPoToLspSchema>;
export type CancelPoAssignmentInput = z.infer<typeof CancelPoAssignmentSchema>;
export type AcceptPoAssignmentInput = z.infer<typeof AcceptPoAssignmentSchema>;
export type DeclinePoAssignmentInput = z.infer<typeof DeclinePoAssignmentSchema>;

export type PoAssignmentStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'cancelled';
