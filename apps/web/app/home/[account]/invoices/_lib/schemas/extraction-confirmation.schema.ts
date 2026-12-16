import { z } from 'zod';

/**
 * Schema for line item data extracted from invoice
 */
export const ExtractedLineItemSchema = z.object({
  description: z.string().min(1, 'Description is required'),
  quantity: z.number().min(0, 'Quantity must be positive'),
  rate: z.number().min(0, 'Rate must be positive'),
  amount: z.number().min(0, 'Amount must be positive'),
});

/**
 * Schema for AI-extracted invoice data that needs user confirmation
 */
export const ExtractedDataSchema = z.object({
  invoice_number: z.string().min(1, 'Invoice number is required'),
  invoice_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  bol_number: z.string().optional(),
  booking_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional().nullable(),
  bol_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional().nullable(),
  carrier_name: z.string().optional(),
  origin: z.string().optional(),
  destination: z.string().optional(),
  total_amount: z.number().min(0, 'Total amount must be positive'),
  currency: z.string().min(1, 'Currency is required'),
  line_items: z.array(ExtractedLineItemSchema).min(1, 'At least one line item is required'),
});

/**
 * Schema for confirming extracted data
 */
export const ConfirmExtractionSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  confirmedData: ExtractedDataSchema,
  isDraft: z.boolean().default(false),
});

/**
 * Schema for saving draft confirmation
 */
export const SaveDraftSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  draftData: ExtractedDataSchema.partial(),
});

export type ExtractedLineItem = z.infer<typeof ExtractedLineItemSchema>;
export type ExtractedData = z.infer<typeof ExtractedDataSchema>;
export type ConfirmExtractionInput = z.infer<typeof ConfirmExtractionSchema>;
export type SaveDraftInput = z.infer<typeof SaveDraftSchema>;
