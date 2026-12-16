'use client';

import { useState, useEffect } from 'react';
import { InvoiceUploadSection } from './invoice-upload-section';
import { ExtractionConfirmationDialog } from './extraction-confirmation-dialog';
import { toast } from '@kit/ui/sonner';

interface InvoiceUploadWithConfirmationFlowProps {
  accountId: string;
  accountSlug: string;
}

/**
 * Wrapper component that integrates upload with extraction confirmation
 * After AI extraction completes, automatically shows confirmation dialog
 */
export function InvoiceUploadWithConfirmationFlow({
  accountId,
  accountSlug,
}: InvoiceUploadWithConfirmationFlowProps) {
  const [pendingInvoiceId, setPendingInvoiceId] = useState<string | null>(null);
  const [completedFiles, setCompletedFiles] = useState<Set<string>>(new Set());

  // Track when files finish processing to show confirmation
  const handleUploadComplete = (files: any[]) => {
    files.forEach((file) => {
      // When a file reaches 'completed' status (extraction finished),
      // show the confirmation dialog
      if (
        file.status === 'completed' &&
        file.invoiceId &&
        !completedFiles.has(file.invoiceId)
      ) {
        console.log('[ConfirmationFlow] Extraction completed, opening dialog for:', file.invoiceId);
        setPendingInvoiceId(file.invoiceId);
      }
    });
  };

  const handleConfirmationSuccess = () => {
    if (pendingInvoiceId) {
      setCompletedFiles((prev) => new Set(prev).add(pendingInvoiceId));
      toast.success('Invoice confirmed and queued for validation');
    }
    setPendingInvoiceId(null);
  };

  return (
    <>
      <InvoiceUploadSection
        accountId={accountId}
        accountSlug={accountSlug}
        onUploadComplete={handleUploadComplete}
      />

      {/* Show confirmation dialog when invoice extraction is complete */}
      {pendingInvoiceId && (
        <ExtractionConfirmationDialog
          invoiceId={pendingInvoiceId}
          accountId={accountId}
          open={true}
          onOpenChange={(open) => {
            if (!open) {
              setPendingInvoiceId(null);
            }
          }}
          onConfirmSuccess={handleConfirmationSuccess}
        />
      )}
    </>
  );
}
