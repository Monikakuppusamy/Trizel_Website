/**
 * Invoice Extraction Confirmation Components
 *
 * This module exports all components, hooks, and utilities
 * related to the invoice extraction confirmation flow.
 */

// Main Components
export { ExtractionPreview } from '../extraction-preview';
export { ExtractionConfirmationDialog } from '../extraction-confirmation-dialog';
export { InvoiceUploadWithConfirmation } from '../invoice-upload-with-confirmation';

// Hooks
export { useExtractionConfirmation } from '../../_lib/hooks/use-extraction-confirmation';

// Server Actions
export {
  confirmExtractionAction,
  saveDraftAction,
  getInvoiceExtractionAction,
} from '../../_lib/server/extraction-actions';

// Schemas and Types
export {
  ExtractedDataSchema,
  ExtractedLineItemSchema,
  ConfirmExtractionSchema,
  SaveDraftSchema,
} from '../../_lib/schemas/extraction-confirmation.schema';

export type {
  ExtractedData,
  ExtractedLineItem,
  ConfirmExtractionInput,
  SaveDraftInput,
} from '../../_lib/schemas/extraction-confirmation.schema';
