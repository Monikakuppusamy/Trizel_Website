'use client';

import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Loader2, AlertCircle } from 'lucide-react';
import { ExtractionPreview } from './extraction-preview';
import { getInvoiceExtractionAction } from '../_lib/server/extraction-actions';
import type { ExtractedData } from '../_lib/schemas/extraction-confirmation.schema';

interface ExtractionConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoiceId: string;
  accountId: string;
  onConfirmSuccess?: () => void;
}

/**
 * Dialog wrapper for the extraction preview component
 * Fetches invoice data and displays the confirmation interface
 */
export function ExtractionConfirmationDialog({
  open,
  onOpenChange,
  invoiceId,
  accountId,
  onConfirmSuccess,
}: ExtractionConfirmationDialogProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invoiceData, setInvoiceData] = useState<{
    extractedData: ExtractedData;
    fileName?: string;
  } | null>(null);

  useEffect(() => {
    if (open && invoiceId) {
      loadInvoiceData();
    }
  }, [open, invoiceId]);

  const loadInvoiceData = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const result = await getInvoiceExtractionAction({
        invoiceId,
        accountId,
      });

      if (result.success && result.invoice) {
        const extractedData = result.invoice.extracted_data as ExtractedData;

        if (!extractedData || !extractedData.invoice_number) {
          setError('No extracted data found for this invoice');
          return;
        }

        setInvoiceData({
          extractedData,
          fileName: result.invoice.file_name ?? undefined,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load invoice data');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmSuccess = () => {
    onOpenChange(false);
    onConfirmSuccess?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Confirm Invoice Extraction</DialogTitle>
          <DialogDescription>
            Review the AI-extracted data and make any necessary corrections before confirming
          </DialogDescription>
        </DialogHeader>

        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Error</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!isLoading && !error && invoiceData && (
          <ExtractionPreview
            invoiceId={invoiceId}
            accountId={accountId}
            extractedData={invoiceData.extractedData}
            fileName={invoiceData.fileName}
            onConfirmSuccess={handleConfirmSuccess}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
